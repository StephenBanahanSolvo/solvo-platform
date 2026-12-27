import { clientIp, turnstileOk, underLimit } from "@/lib/turnstile";
import { greetName } from "@/lib/spam";
import { NextRequest } from "next/server";
import { db, ulid, now } from "@/lib/db";
import { formError, redirectTo, str, normaliseEmail, looksLikeEmail } from "@/lib/http";
import { sendPlain } from "@/lib/email";
import { notify } from "@/lib/notify";
import { coord, coverage } from "@/lib/coverage";
import { storeEnquiryFile } from "@/lib/jobfiles";
import { rates } from "@/lib/rates";
import { spamReason } from "@/lib/spam";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const name = str(form.get("name"));
  const email = normaliseEmail(form.get("email"));
  const phone = str(form.get("phone"));
  const address = str(form.get("address"));
  const urgencyRaw = str(form.get("urgency"));
  // BR-50, C6-10: an emergency enquiry exists only once emergencies are open to everyone.
  const urgency = urgencyRaw === "emergency" && (await rates()).emergencyOpenToAll ? "emergency" : "routine";
  const jobType = str(form.get("job_type"));
  const description = str(form.get("description"));
  const preferred = str(form.get("preferred"));
  const consent = str(form.get("consent")) === "1";

  if (!name) return formError("/enquire", "Please tell us your name.");
  if (!looksLikeEmail(email))
    return formError("/enquire", "That email address does not look right.");
  if (!description)
    return formError("/enquire", "Please tell us what the problem is.");
  if (!consent)
    return formError("/enquire", "We need your agreement in order to store your details.");

  // C6-04: the same service-area check as sign-up, when a location was given.
  const c = await coverage(coord(form.get("lat"), 90), coord(form.get("lng"), 180));
  if (c.status === "outside")
    return formError("/enquire", `We don't cover your area yet: that location is about ${c.km} km from our base, and we work within ${c.radius} km.`);
  const area = c.status === "inside" ? `${c.km} km from base` : "";

  // X-26: at most 5 enquiries an hour from one connection.
  const ip = clientIp(req);
  if (!(await underLimit("enquiry", ip, 5))) return formError("/enquire", "Too many tries from this connection. Please try again in an hour, or message us on WhatsApp.");
  // X-26: a failed Turnstile check is kept as spam for the office to look at (nothing typed is lost).
  const humanChecked = await turnstileOk(form, ip, "enquiry");
  // C6-13: caught spam is kept for the office to check, but sends nothing.
  const spam = spamReason({
    honeypot: str(form.get("hp_extra")),
    renderedAt: Number(str(form.get("form_t"))) || null,
    now: now(),
    name,
    description,
  }) ?? (humanChecked ? null : "security check (Turnstile) failed");

  const d = await db();
  const id = ulid();

  await d
    .prepare(
      `INSERT INTO enquiries
         (id, name, phone, email, job_type, address_text, urgency, description, preferred_times, consent_at, spam_reason)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      name,
      phone || null,
      email,
      jobType || null,
      address || null,
      urgency,
      description,
      preferred || null,
      now(),
      spam,
    )
    .run();

  // To the sender it looks sent; nothing is stored or emailed beyond the row.
  if (spam) return redirectTo("/enquire?sent=1");

  // C6-05: optional photos and short video, filed under the enquiry.
  let stored = 0;
  const problems: string[] = [];
  for (const f of form.getAll("files").slice(0, 4)) {
    if (!(f instanceof File) || !f.size) continue;
    const r = await storeEnquiryFile(id, f);
    if ("error" in r) problems.push(`${f.name}: ${r.error}`);
    else stored++;
  }

  await sendPlain({
    to: email,
    subject: "We have your enquiry",
    template: "enquiry-client",
    relatedId: id,
    text: `Hello${greetName(name) ? " " + greetName(name) : ""},

Thank you for getting in touch. We have your enquiry. A member of the team will assess it and, for requested work, propose a date and time for a first visit.

What you told us:
${description}

If it is urgent, reply to this email and put URGENT at the start of the subject - it reaches us directly.

Solvo Home Services
Home maintenance, engineered.`,
  });

  // C6-08/C6-10: the office's inbox, flagged loudly for emergencies — through
  // notify() so it is also an in-app item on A1/A3.
  await notify({ kind: "office" }, {
    kind: urgency === "emergency" ? "emergency_enquiry" : "enquiry",
    title: `${urgency === "emergency" ? "EMERGENCY enquiry" : "New enquiry"} — ${name}`,
    body: `${name} <${email}>${phone ? ` ${phone}` : ""}\nType:    ${jobType || "(not given)"}\nUrgency: ${urgency}\nWhere:   ${address || "(not given)"}${area ? ` (${area})` : ""}\nSuits:   ${preferred || "(not given)"}${stored ? `\nFiles:   ${stored}` : ""}\n\n${description}`,
    link: `/admin/enquiries/${id}`,
    urgent: urgency === "emergency",
    // Test enquiries (bin/e2e-flow, .invalid) never mail the real office inbox.
    email: !email.endsWith(".invalid"),
  });

  return redirectTo(`/enquire?sent=1${problems.length ? `&error=${encodeURIComponent(`Your enquiry was sent, but ${problems.join("; ")}`)}` : ""}`);
}

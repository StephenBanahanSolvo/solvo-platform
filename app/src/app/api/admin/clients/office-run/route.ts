import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { isOffice } from "@/lib/authz";
import { sendHandoverEmail } from "@/lib/claim-mail";
import { db, now, ulid } from "@/lib/db";
import { redirectTo, str } from "@/lib/http";
import { isPlaceholderEmail, placeholderEmail } from "@/lib/officerun";

export const dynamic = "force-dynamic";

type Client = { id: string; email: string; name: string | null; contact_name: string | null; is_company: number; office_run: number; password_hash: string; anonymised_at: number | null };

/**
 * A4-17 to A4-19: what the office does on a client it added.
 *  - details:  change the name, company, contact person, phone, email and NIF
 *              (office-run accounts only: once handed over, the client keeps
 *              their own details).
 *  - property: add another property (A4-17: a company can have several).
 *  - handover: needs a real email; clears office-run and sends the set-up link.
 *  - resend:   a new set-up link for a handed-over client who has not set a
 *              password yet (the link lasts 14 days).
 */
export async function POST(req: NextRequest) {
  const me = await currentUser();
  if (!me) return redirectTo("/login");
  if (!isOffice(me)) return redirectTo("/dashboard?denied=1");
  const form = await req.formData();
  const id = str(form.get("user_id"));
  const action = str(form.get("action"));
  const here = `/admin/users/${id}`;
  const back = (msg: string, ok = false) => redirectTo(`${here}?${ok ? "ok" : "error"}=${encodeURIComponent(msg)}`);
  const d = await db();
  const c = await d
    .prepare("SELECT id, email, name, contact_name, is_company, office_run, password_hash, anonymised_at FROM users WHERE id = ? AND role = 'client'")
    .bind(id)
    .first<Client>();
  if (!c || c.anonymised_at) return redirectTo("/admin/users");

  if (action === "details") {
    if (!c.office_run) return back("Only an account you still run can be changed here.");
    const company = !!c.is_company;
    const person = str(form.get("name")).slice(0, 120);
    const companyName = str(form.get("company_name")).slice(0, 120);
    const phone = str(form.get("phone")).slice(0, 40) || null;
    const email = str(form.get("email")).toLowerCase().slice(0, 200);
    const nif = str(form.get("nif")).replace(/\s+/g, "").slice(0, 20) || null;
    if (!person) return back(company ? "Give the contact person's name." : "Give the client's name.");
    if (company && !companyName) return back("Give the company name.");
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return back("That email address does not look right.");
    if (nif && !/^\d{9}$/.test(nif)) return back("A Portuguese NIF has 9 digits.");
    if (email) {
      const taken = await d.prepare("SELECT 1 FROM users WHERE LOWER(email) = ? AND id <> ?").bind(email, id).first();
      if (taken) return back("Someone else already has that email address.");
    }
    await d
      .prepare("UPDATE users SET name = ?, contact_name = ?, phone = ?, email = ?, nif = ?, updated_at = ? WHERE id = ? AND office_run = 1")
      .bind(company ? companyName : person, company ? person : null, phone, email || placeholderEmail(id), nif, now(), id)
      .run();
    await audit(me, "user", id, "office_run:details", { email_given: !!email });
    return back("Details saved.", true);
  }

  if (action === "property") {
    const label = str(form.get("label")).slice(0, 60) || "Property";
    const address = str(form.get("address")).slice(0, 500);
    const access = str(form.get("access")).slice(0, 1000) || null;
    if (!c.office_run) return back("Only an account you still run can have properties added here.");
    if (!address) return back("Give the property's address.");
    await d.prepare("INSERT INTO properties (id, user_id, label, address_text, access_notes) VALUES (?, ?, ?, ?, ?)").bind(ulid(), id, label, address, access).run();
    await audit(me, "user", id, "office_run:property", { label });
    return back(`${label} added.`, true);
  }

  if (action === "handover") {
    if (!c.office_run) return back("This account has already been handed over.");
    if (isPlaceholderEmail(c.email)) return back("Add their email address first: the set-up link goes there.");
    const r = await d.prepare("UPDATE users SET office_run = 0, handed_over_at = ?, updated_at = ? WHERE id = ? AND office_run = 1").bind(now(), now(), id).run();
    if (!r.meta.changes) return back("This account has just been handed over.");
    const sent = await sendHandoverEmail(c);
    await audit(me, "user", id, "office_run:handover", { sent: sent.sent });
    return sent.sent
      ? back(`Handed over. The set-up link has gone to ${c.email}; from now on they get emails like any client.`, true)
      : back(`Handed over, but the email did not go (${sent.error ?? "unknown error"}). Use Send the set-up link again.`);
  }

  if (action === "resend") {
    if (c.office_run) return back("Hand the account over first.");
    if (c.password_hash !== "unclaimed") return back("They have already set a password.");
    const sent = await sendHandoverEmail(c);
    await audit(me, "user", id, "office_run:resend", { sent: sent.sent });
    return sent.sent ? back(`A new set-up link has gone to ${c.email}.`, true) : back(`The email did not go: ${sent.error ?? "unknown error"}.`);
  }

  return back("Unknown action.");
}

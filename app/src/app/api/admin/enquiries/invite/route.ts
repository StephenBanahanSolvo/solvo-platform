import { greetName } from "@/lib/spam";
import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { isOffice } from "@/lib/authz";
import { db, env } from "@/lib/db";
import { sendPlain } from "@/lib/email";
import { redirectTo, str } from "@/lib/http";
import { eur, rates } from "@/lib/rates";

export const dynamic = "force-dynamic";

/** A3-06: invite an enquirer to become a member. */
export async function POST(req: NextRequest) {
  const me = await currentUser();
  if (!me) return redirectTo("/login");
  if (!isOffice(me)) return redirectTo("/dashboard?denied=1");
  const id = str((await req.formData()).get("enquiry_id"));
  const d = await db();
  const e = await d.prepare("SELECT id, name, email FROM enquiries WHERE id = ?").bind(id).first<{ id: string; name: string; email: string }>();
  if (!e) return redirectTo("/admin/requests?tab=enquiries");
  const r = await rates();
  const site = (await env()).SITE_URL;
  const res = await sendPlain({
    to: e.email,
    subject: "An invitation to join Solvo",
    template: "enquiry-invite",
    relatedId: id,
    text: `Hello${greetName(e.name) ? " " + greetName(e.name) : ""},

Thank you for getting in touch with Solvo. You are welcome to become a member: for ${eur(r.membershipPriceEur)} a month you get ${eur(r.membershipCreditEur)} of work included every month, member rates on everything, no call-out fee on scheduled visits, and priority in an emergency.

Join here: ${site}/signup
Everything about membership: ${site}/about

${me.name ?? "Solvo"}
Solvo Home Services`,
  });
  return redirectTo(`/admin/enquiries/${id}?${res.sent ? "ok" : "error"}=${encodeURIComponent(res.sent ? "Invitation sent." : `The email did not send: ${res.error}`)}`);
}

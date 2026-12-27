import { db, env, now } from "./db";
import { sendPlain } from "./email";
import { greetName } from "./spam";
import { setupLines, setupLink } from "./claim";

/**
 * X-25: email a set-up link to a client made from an enquiry who tries to sign
 * up or sign in. At most one every 10 minutes per person, so the forms cannot
 * be used to flood someone's inbox.
 */
export async function sendSetupEmail(user: { id: string; email: string; name: string | null }): Promise<void> {
  const d = await db();
  const recent = await d
    .prepare("SELECT 1 FROM email_tokens WHERE user_id = ? AND kind = 'reset' AND created_at > ? LIMIT 1")
    .bind(user.id, now() - 600)
    .first();
  if (recent) return;
  const e = await env();
  const g = greetName(user.name ?? "");
  await sendPlain({
    to: user.email,
    subject: "Set up your Solvo account",
    template: "setup",
    relatedId: user.id,
    text: `Hello${g ? " " + g : ""},

We already have your details from the enquiry you sent us, so your Solvo account is ready.

${setupLines(await setupLink(d, e.SITE_URL, user.id, "/dashboard"))}

If this was not you, you can ignore this message.

Solvo Home Services
Home maintenance, engineered.`,
  });
}

/**
 * A4-19: hand over an office-run account. The client gets the set-up link
 * (X-25) and from then on is emailed like any client. Call only after
 * office_run is cleared, or the mailer refuses the message (BR-59).
 */
export async function sendHandoverEmail(user: { id: string; email: string; name: string | null; contact_name: string | null; is_company: number }): Promise<{ sent: boolean; error?: string }> {
  const d = await db();
  const e = await env();
  const g = greetName((user.is_company ? user.contact_name : user.name) ?? "");
  return sendPlain({
    to: user.email,
    subject: "Your Solvo account is ready",
    template: "handover",
    relatedId: user.id,
    text: `Hello${g ? " " + g : ""},

Solvo has set up an account for ${user.is_company && user.name ? user.name : "you"}, with the work we have arranged together so far: jobs, photos, reports, documents and invoices are all in it.

${setupLines(await setupLink(d, e.SITE_URL, user.id, "/dashboard"))}

From now on we will email you about your jobs: proposals to approve, booking confirmations, reminders and invoices.

If you weren't expecting this, you can ignore this message.

Solvo Home Services
Home maintenance, engineered.`,
  });
}

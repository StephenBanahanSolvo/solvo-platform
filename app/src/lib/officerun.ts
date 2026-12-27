/**
 * A4-17, A4-18, BR-59: clients the office adds and runs until handover.
 *
 * An office-run account (users.office_run = 1) gets no emails, reminders or
 * notifications from the app until the office hands it over (A4-19). It has
 * no password (password_hash 'unclaimed', as X-25), so nobody can sign in.
 * When the office has no email address for it yet, the row holds a
 * placeholder under .invalid, which the mailer can never deliver.
 *
 * No next/headers here: the Cron worker (src/worker.ts) uses this too.
 */

export const NO_EMAIL_DOMAIN = "no-email.solvohome.invalid";

export function placeholderEmail(id: string): string {
  return `client-${id.toLowerCase()}@${NO_EMAIL_DOMAIN}`;
}

/** Is this the stand-in address of a client added without an email? */
export function isPlaceholderEmail(email: string | null | undefined): boolean {
  return !!email && email.toLowerCase().endsWith("@" + NO_EMAIL_DOMAIN);
}

/** What to show for an address: nothing for a placeholder. */
export function shownEmail(email: string | null | undefined): string {
  return email && !isPlaceholderEmail(email) ? email : "";
}

/**
 * A2-29: a job paid in advance sends its client no email: the office told
 * them directly. In-app notices still appear. Office and staff mail is not
 * affected, because only the job's own client's address matches.
 */
export async function isPrepaidJobClient(d: D1Database, relatedId: string | null | undefined, addr: string): Promise<boolean> {
  if (!relatedId) return false;
  const r = await d
    .prepare("SELECT 1 FROM jobs j JOIN users u ON u.id = j.user_id WHERE j.id = ? AND j.prepaid_eur IS NOT NULL AND LOWER(u.email) = LOWER(?) LIMIT 1")
    .bind(relatedId, addr)
    .first();
  return !!r;
}

/** BR-59: does this address belong to an account the office still runs? */
export async function isOfficeRunAddress(d: D1Database, addr: string): Promise<boolean> {
  const r = await d.prepare("SELECT 1 FROM users WHERE LOWER(email) = LOWER(?) AND office_run = 1 LIMIT 1").bind(addr).first();
  return !!r;
}

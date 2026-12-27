import { env, db, ulid, now } from "./db";
import { isOfficeRunAddress, isPrepaidJobClient } from "./officerun";
import { buildICS, buildInviteMIME, buildPlainMIME, type IcsAttendee } from "./ics";

/**
 * Sending goes through the solvo-mailer Worker over a service binding.
 * `cloudflare:email` cannot be imported here: `next build` evaluates route
 * modules under Node, and OpenNext's esbuild pass cannot resolve the bare
 * specifier. Both are build-time failures, so no amount of lazy importing
 * fixes them. mailer/src/index.js holds the capability.
 */
async function deliver(from: string, to: string, raw: string) {
  // RFC 2606 reserves .invalid: it can never be delivered. The e2e fixtures
  // (bin/fixture) use it, so tests exercise every send path and leave an
  // email_log row without mailing anyone or bouncing off our sending domain.
  if (to.toLowerCase().endsWith(".invalid")) throw new Error("test address (.invalid), not sent");
  // BR-59: an account the office still runs gets no email until handover.
  if (await isOfficeRunAddress(await db(), to)) throw new Error("office-run account (BR-59), not sent");
  const e = await env();
  const r = await e.MAILER.sendRaw({ from, to, raw });
  if (!r.sent) throw new Error(r.error || "mailer refused the message");
}

/**
 * Every send is recorded in email_log BEFORE and after the attempt, because a
 * send that throws and leaves no trace is the failure mode we cannot debug.
 * The reminder cron also reads this table to stay idempotent (Rule 8).
 */
async function record(
  to: string,
  template: string,
  relatedId: string | null,
  fn: () => Promise<void>,
): Promise<{ sent: boolean; error?: string }> {
  const d = await db();
  const id = ulid();
  await d
    .prepare(
      "INSERT INTO email_log (id, to_addr, template, related_id) VALUES (?, ?, ?, ?)",
    )
    .bind(id, to, template, relatedId)
    .run();
  try {
    if (await isPrepaidJobClient(d, relatedId, to)) throw new Error("job paid in advance (A2-29), not sent");
    await fn();
    await d
      .prepare("UPDATE email_log SET sent_at = ?, updated_at = ? WHERE id = ?")
      .bind(now(), now(), id)
      .run();
    return { sent: true };
  } catch (e) {
    const msg = String((e as Error)?.message || e);
    await d
      .prepare("UPDATE email_log SET error = ?, updated_at = ? WHERE id = ?")
      .bind(msg, now(), id)
      .run();
    return { sent: false, error: msg };
  }
}

export async function sendPlain(opts: {
  to: string;
  subject: string;
  text: string;
  html?: string;
  template: string;
  relatedId?: string | null;
}) {
  const e = await env();
  return record(opts.to, opts.template, opts.relatedId ?? null, async () => {
    const raw = buildPlainMIME({
      from: e.MAIL_FROM,
      fromName: e.MAIL_FROM_NAME,
      to: opts.to,
      subject: opts.subject,
      text: opts.text,
      html: opts.html,
    });
    await deliver(e.MAIL_FROM, opts.to, raw);
  });
}

export async function sendInvite(opts: {
  to: string;
  attendees: IcsAttendee[];
  subject: string;
  text: string;
  method: "REQUEST" | "CANCEL";
  uid: string;
  sequence: number;
  summary: string;
  description?: string;
  location?: string;
  dtstart: Date;
  dtend: Date;
  template: string;
  relatedId?: string | null;
}) {
  const e = await env();
  return record(opts.to, opts.template, opts.relatedId ?? null, async () => {
    const ics = buildICS({
      method: opts.method,
      uid: opts.uid,
      sequence: opts.sequence,
      summary: opts.summary,
      description: opts.description,
      location: opts.location,
      dtstart: opts.dtstart,
      dtend: opts.dtend,
      // ORGANIZER must equal the sending address or clients will not render
      // Accept/Decline at all (calendar-broker, 2026-08-30).
      organizer: { name: e.MAIL_FROM_NAME, email: e.MAIL_FROM },
      attendees: opts.attendees,
    });
    const raw = buildInviteMIME({
      from: e.MAIL_FROM,
      fromName: e.MAIL_FROM_NAME,
      to: opts.to,
      subject: opts.subject,
      text: opts.text,
      ics,
      method: opts.method,
    });
    await deliver(e.MAIL_FROM, opts.to, raw);
  });
}

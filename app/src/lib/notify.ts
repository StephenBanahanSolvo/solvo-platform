import { db, env, now, setting, ulid } from "./db";
import { sendPlain } from "./email";
import { setupLines, setupLink, UNCLAIMED } from "./claim";

/**
 * Notifications (spec v0.7 Section 4 table, C3-06, A1-03).
 *
 * With no phone app there is no push, so an in-app list alone would mean a
 * new request — or an emergency — alerts nobody until someone happens to open
 * the site. Until push exists, every notification is therefore ALSO emailed
 * (implementation plan, stage 3). That departs from the table's "Email too"
 * column on purpose; Steve has been told.
 *
 * Office notifications: one in-app row per Owner/Office user, and ONE email
 * to the `admin_email` setting (as phase 1 did), so the office inbox gets one
 * copy rather than one per staff member, and changing who receives it is an
 * UPDATE at handover.
 */

export type Audience =
  | { kind: "client"; userId: string }
  | { kind: "office" }
  | { kind: "technicians"; jobId: string }
  | { kind: "user"; userId: string };

export type Note = {
  kind: string;
  title: string;
  body: string;
  link?: string;
  jobId?: string | null;
  urgent?: boolean;
  /** false when the same news has just gone out in its own email (e.g. a calendar invitation). */
  email?: boolean;
  /** The client this is about, when there is no job (emergency taps, deletion requests). */
  aboutUserId?: string;
};

async function recipients(a: Audience): Promise<{ id: string; email: string; name: string | null; email_notifications?: number; unclaimed?: number }[]> {
  const d = await db();
  if (a.kind === "client" || a.kind === "user") {
    const r = await d
      // BR-59: an account the office still runs gets no notifications until handover.
      .prepare(`SELECT id, email, name, email_notifications, password_hash = '${UNCLAIMED}' AS unclaimed FROM users WHERE id = ? AND office_run = 0`)
      .bind(a.userId)
      .first<{ id: string; email: string; name: string | null; email_notifications: number; unclaimed: number }>();
    return r ? [r] : [];
  }
  if (a.kind === "office") {
    const { results } = await d
      .prepare(
        `SELECT id, email, name FROM users
          WHERE role = 'admin' AND COALESCE(staff_role, 'owner') IN ('owner','office')`,
      )
      .all<{ id: string; email: string; name: string | null }>();
    return results ?? [];
  }
  const { results } = await d
    .prepare(
      `SELECT u.id, u.email, u.name FROM job_assignees a JOIN users u ON u.id = a.user_id
        WHERE a.job_id = ?`,
    )
    .bind(a.jobId)
    .all<{ id: string; email: string; name: string | null }>();
  return results ?? [];
}

export async function notify(a: Audience, n: Note): Promise<void> {
  const d = await db();
  const people = await recipients(a);
  const t = now();
  const ids: string[] = [];
  if (people.length) {
    await d.batch(
      people.map((p) => {
        const id = ulid();
        ids.push(id);
        return d
          .prepare(
            `INSERT INTO notifications (id, user_id, job_id, kind, title, body, link, urgent, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(id, p.id, n.jobId ?? null, n.kind, n.title, n.body, n.link ?? null, n.urgent ? 1 : 0, t, t);
      }),
    );
  }

  const e = await env();
  const link = n.link ? `\n\n${new URL(n.link, e.SITE_URL).toString()}` : "";
  const subject = `${n.urgent ? "[EMERGENCY] " : ""}${n.title}`;
  const text = `${n.body}${link}\n\nSolvo Home Services\nHome maintenance, engineered.`;

  // X-25: a client made from an enquiry has no password yet; their email gets a set-up link instead.
  const unclaimedIds = new Map(people.filter((p) => p.unclaimed).map((p) => [p.email, p.id]));
  let to: string[];
  if (a.kind === "office") {
    const adminEmail = await setting<string>("admin_email", "");
    to = adminEmail ? [adminEmail] : people.map((p) => p.email);
    // A job belonging to a test client (bin/fixture, @e2e.invalid) never
    // mails the real office inbox. The in-app rows above are still written,
    // so tests exercise everything except the delivery itself.
    const c = n.jobId
      ? await d.prepare("SELECT u.email FROM jobs j JOIN users u ON u.id = j.user_id WHERE j.id = ?").bind(n.jobId).first<{ email: string }>()
      : n.aboutUserId
        ? await d.prepare("SELECT email FROM users WHERE id = ?").bind(n.aboutUserId).first<{ email: string }>()
        : null;
    if (c?.email.toLowerCase().endsWith(".invalid")) to = [];
  } else {
    // C13-04: a person who switched email notifications off still gets the
    // in-app row. Urgent ones are always emailed.
    to = people.filter((p) => p.email_notifications !== 0 || n.urgent).map((p) => p.email);
  }

  if (n.email === false) to = [];
  let anySent = false;
  for (const addr of to) {
    const uid = unclaimedIds.get(addr);
    const body =
      uid && n.link && a.kind !== "office"
        ? `${n.body}\n\n${setupLines(await setupLink(d, e.SITE_URL, uid, n.link))}\n\nSolvo Home Services\nHome maintenance, engineered.`
        : text;
    const r = await sendPlain({ to: addr, subject, text: body, template: `notify-${n.kind}`, relatedId: n.jobId ?? null });
    anySent = anySent || r.sent;
  }
  if (anySent && ids.length) {
    await d
      .prepare(`UPDATE notifications SET emailed_at = ? WHERE id IN (${ids.map(() => "?").join(",")})`)
      .bind(now(), ...ids)
      .run();
  }
}

export async function unreadCount(userId: string): Promise<number> {
  const d = await db();
  const r = await d
    .prepare("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL")
    .bind(userId)
    .first<{ n: number }>();
  return r?.n ?? 0;
}

/** Opening a job counts as reading what we told you about it. */
export async function markJobRead(userId: string, jobId: string): Promise<void> {
  const d = await db();
  await d
    .prepare("UPDATE notifications SET read_at = ?, updated_at = ? WHERE user_id = ? AND job_id = ? AND read_at IS NULL")
    .bind(now(), now(), userId, jobId)
    .run();
}

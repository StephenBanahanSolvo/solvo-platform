import { dmy } from "@/lib/dates";
import { anonymiseClient } from "./anonymise";

/**
 * BR-52, X-04: free accounts unused for 2 years are deleted, with warnings
 * 30 and 7 days before. Run daily by the Worker cron (src/worker.ts). Pure
 * D1/R2 with the mail sender passed in, so the Worker entry can import it.
 *
 * Activity is users.last_active_at, moved by currentUser() on any signed-in
 * use (src/lib/auth.ts), which also clears a warning. Everything is derived
 * from current rows, so a second run the same day does nothing new.
 */
export const RETENTION = { idleSeconds: 730 * 86400, warnSeconds: 30 * 86400, remindSeconds: 7 * 86400 };

export type RetentionDeps = {
  db: D1Database;
  media: R2Bucket;
  siteUrl: string;
  now: number;
  send: (to: string, subject: string, text: string, template: string, relatedId: string) => Promise<void>;
};

type Row = { id: string; email: string; name: string | null; client_code: string | null; last_active_at: number; retention_delete_at: number | null };

/** Free clients, not yet deleted, with nothing open: no live job and no unpaid charge. */
const ELIGIBLE = `u.role = 'client' AND u.is_member = 0 AND u.anonymised_at IS NULL AND u.office_run = 0
  AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.user_id = u.id
                   AND j.status IN ('Requested','Proposed','Confirmed','In progress','Under review','Completed'))
  AND NOT EXISTS (SELECT 1 FROM charges c WHERE c.user_id = u.id AND c.status = 'due')`;

const fmt = (unix: number) =>
  dmy(unix);
const hello = (name: string | null) => `Hello${name ? " " + name.split(" ")[0] : ""},`;

export async function retentionSweep(x: RetentionDeps): Promise<{ warned: number; reminded: number; deleted: number; held: number }> {
  const { db: d, now: t } = x;
  const { idleSeconds: IDLE, warnSeconds: WARN, remindSeconds: REMIND } = RETENTION;
  const out = { warned: 0, reminded: 0, deleted: 0, held: 0 };

  // A warned account that is no longer eligible (became a member, or has an
  // open job or charge) starts again: it gets a fresh warning when it next qualifies.
  const held = await d
    .prepare(`UPDATE users SET retention_warned_at = NULL, retention_reminded_at = NULL, retention_delete_at = NULL
               WHERE retention_warned_at IS NOT NULL AND id NOT IN (SELECT u.id FROM users u WHERE ${ELIGIBLE})`)
    .run();
  out.held = held.meta.changes ?? 0;

  // 1. Warn, 30 days ahead (never less than 30 days' notice).
  const { results: toWarn } = await d
    .prepare(`SELECT u.id, u.email, u.name, u.client_code, COALESCE(u.last_active_at, u.created_at) AS last_active_at, u.retention_delete_at FROM users u
               WHERE ${ELIGIBLE} AND u.retention_warned_at IS NULL AND COALESCE(u.last_active_at, u.created_at) <= ?`)
    .bind(t - IDLE + WARN)
    .all<Row>();
  for (const u of toWarn ?? []) {
    const when = Math.max(u.last_active_at + IDLE, t + WARN);
    const r = await d
      .prepare("UPDATE users SET retention_warned_at = ?, retention_reminded_at = NULL, retention_delete_at = ? WHERE id = ? AND retention_warned_at IS NULL")
      .bind(t, when, u.id)
      .run();
    if (!r.meta.changes) continue;
    out.warned++;
    await x.send(
      u.email,
      `Your Solvo account will be deleted on ${fmt(when)}`,
      `${hello(u.name)}\n\nYou have not used your free Solvo account for nearly two years. As our privacy notice says, unused accounts are deleted, so yours will be deleted on ${fmt(when)}, together with your house profile, photos, videos and documents.\n\nTo keep it, just sign in before then:\n${x.siteUrl}/login\n\nTo keep a copy of your data first, sign in and choose Account, then Download my data.\n\nSolvo Home Services`,
      "retention-warning",
      `${u.id}:${t}`,
    );
  }

  // 2. Remind, 7 days ahead.
  const { results: toRemind } = await d
    .prepare(`SELECT u.id, u.email, u.name, u.client_code, COALESCE(u.last_active_at, u.created_at) AS last_active_at, u.retention_delete_at FROM users u
               WHERE ${ELIGIBLE} AND u.retention_warned_at IS NOT NULL AND u.retention_reminded_at IS NULL
                 AND u.retention_delete_at - ? <= ? AND u.retention_delete_at > ?`)
    .bind(t, REMIND, t)
    .all<Row>();
  for (const u of toRemind ?? []) {
    await d.prepare("UPDATE users SET retention_reminded_at = ? WHERE id = ?").bind(t, u.id).run();
    out.reminded++;
    await x.send(
      u.email,
      `Reminder: your Solvo account will be deleted on ${fmt(u.retention_delete_at!)}`,
      `${hello(u.name)}\n\nThis is a reminder that your unused Solvo account, with your house profile, photos, videos and documents, will be deleted on ${fmt(u.retention_delete_at!)}.\n\nTo keep it, sign in before then:\n${x.siteUrl}/login\n\nTo keep a copy of your data first, sign in and choose Account, then Download my data.\n\nSolvo Home Services`,
      "retention-reminder",
      `${u.id}:${t}`,
    );
  }

  // 3. Delete, once the date has passed with no activity since the warning.
  const { results: toDelete } = await d
    .prepare(`SELECT u.id, u.email, u.name, u.client_code, COALESCE(u.last_active_at, u.created_at) AS last_active_at, u.retention_delete_at FROM users u
               WHERE ${ELIGIBLE} AND u.retention_warned_at IS NOT NULL AND u.retention_delete_at <= ?
                 AND COALESCE(u.last_active_at, u.created_at) <= u.retention_warned_at`)
    .bind(t)
    .all<Row>();
  const { results: office } = await d
    .prepare("SELECT id FROM users WHERE role = 'admin' AND COALESCE(staff_role,'owner') IN ('owner','office')")
    .all<{ id: string }>();
  for (const u of toDelete ?? []) {
    const { files, statements } = await anonymiseClient(d, x.media, u, t);
    const ulidish = () => crypto.randomUUID().replace(/-/g, "").toUpperCase().slice(0, 26);
    const label = u.client_code ?? "a client";
    await d.batch([
      ...statements,
      d
        .prepare("INSERT INTO audit_log (id, actor_id, actor_name, entity, entity_id, action, detail) VALUES (?, NULL, 'system', 'user', ?, 'anonymised', ?)")
        .bind(ulidish(), u.id, JSON.stringify({ why: "inactive 2 years (BR-52)", files, last_active_at: u.last_active_at })),
      ...(office ?? []).map((o) =>
        d
          .prepare("INSERT INTO notifications (id, user_id, kind, title, body, link) VALUES (?, ?, 'retention', ?, ?, ?)")
          .bind(ulidish(), o.id, `Unused account deleted — ${label}`, `The free account ${label} had not been used for 2 years and was deleted after two warnings (BR-52). Bills and payments are kept.`, `/admin/users/${u.id}`),
      ),
    ]);
    out.deleted++;
  }
  return out;
}

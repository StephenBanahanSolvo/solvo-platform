import { auditStmt } from "./audit";
import type { User } from "./auth";
import { addMonths } from "./credit-core";
import { takeStmt } from "./credit";
import { db, now, setting, ulid } from "./db";
import { notify } from "./notify";
import { eurExact, rates } from "./rates";

/**
 * Membership start and end (C5-10, BR-53, BR-24, C13-08), shared by the
 * Stripe webhook, the return page, the account page and the office.
 */

/** BR-53: one month's credit for one Stripe invoice; a second call for the same invoice adds nothing. */
export async function creditForInvoice(userId: string, invoiceId: string): Promise<boolean> {
  const d = await db();
  const r = await rates();
  const months = await setting<number>("credit_rollover_months", 3);
  const t = now();
  const res = await d
    .prepare(
      `INSERT OR IGNORE INTO credit_entries (id, user_id, kind, amount_eur, expires_at, source_id, reason, created_by, created_at)
       VALUES (?, ?, 'topup', ?, ?, ?, 'Monthly membership payment (Stripe, BR-53)', NULL, ?)`,
    )
    .bind(ulid(), userId, r.membershipCreditEur, addMonths(t, months), invoiceId, t)
    .run();
  return !!res.meta.changes;
}

/** C5-10: a Stripe membership starts. Idempotent. */
export async function startStripeMembership(userId: string, customerId: string, subscriptionId: string, status: string): Promise<boolean> {
  const d = await db();
  const t = now();
  const res = await d
    .prepare(
      `UPDATE users SET is_member = 1, membership_requested_at = NULL, membership_source = 'stripe',
              member_since = CASE WHEN is_member = 1 AND member_since IS NOT NULL THEN member_since ELSE ? END,
              stripe_customer_id = ?, stripe_subscription_id = ?, stripe_sub_status = ?, membership_ends_at = NULL, updated_at = ?
        WHERE id = ? AND (is_member = 0 OR COALESCE(stripe_subscription_id, '') <> ?)`,
    )
    .bind(t, customerId, subscriptionId, status, t, userId, subscriptionId)
    .run();
  if (!res.meta.changes) return false;
  await d.batch([await auditStmt(null, "user", userId, "membership:stripe_started", { subscription: subscriptionId })]);
  const u = await d.prepare("SELECT name, email, client_code FROM users WHERE id = ?").bind(userId).first<{ name: string | null; email: string; client_code: string | null }>();
  await notify({ kind: "client", userId }, {
    kind: "membership",
    title: "Welcome to Solvo Plus",
    body: "Your Solvo Plus account and this month's credit are active now. Your added benefits are available from your account. Each monthly payment adds the next month's credit automatically.",
    link: "/account",
  });
  await notify({ kind: "office" }, {
    kind: "membership",
    title: `New Solvo Plus member — ${u?.name ?? u?.email ?? userId}`,
    body: `${u?.name ?? u?.email}${u?.client_code ? ` (${u.client_code})` : ""} joined Solvo Plus and set up payment through Stripe (C5-10).`,
    link: `/admin/users/${userId}`,
    aboutUserId: userId,
  });
  return true;
}

/**
 * A membership ends (BR-24): member rates stop and unused credit is
 * forfeited. `why` goes in the audit, the ledger and the office note.
 */
export async function endMembership(userId: string, by: User | null, why: string, opts: { tellClient?: string; tellOffice?: boolean } = {}): Promise<number> {
  const d = await db();
  const t = now();
  const me = await d.prepare("SELECT is_member, name, email FROM users WHERE id = ?").bind(userId).first<{ is_member: number; name: string | null; email: string }>();
  if (!me?.is_member) {
    await d.prepare("UPDATE users SET membership_ends_at = NULL, updated_at = ? WHERE id = ?").bind(t, userId).run();
    return 0;
  }
  const forfeit = await takeStmt(userId, Infinity, "forfeit", { by: by?.id ?? null, reason: `${why} (BR-24)` });
  await d.batch([
    d
      .prepare("UPDATE users SET is_member = 0, membership_requested_at = NULL, membership_ends_at = NULL, membership_source = NULL, updated_at = ? WHERE id = ? AND is_member = 1")
      .bind(t, userId),
    ...(forfeit.stmt ? [forfeit.stmt] : []),
    await auditStmt(by, "user", userId, "membership:ended", { why, forfeited: forfeit.taken }),
  ]);
  if (opts.tellClient)
    await notify({ kind: "client", userId }, { kind: "membership", title: "Your Solvo Plus membership has ended", body: opts.tellClient, link: "/account", urgent: true });
  if (opts.tellOffice !== false)
    await notify({ kind: "office" }, {
      kind: "membership_cancelled",
      title: `Solvo Plus ended — ${me.name ?? me.email}`,
      body: `${why}.${forfeit.taken ? ` ${eurExact(forfeit.taken)} of credit was forfeited.` : ""}`,
      link: `/admin/users/${userId}`,
      aboutUserId: userId,
    });
  return forfeit.taken;
}

export type PaymentRow = {
  id: string;
  user_id: string;
  job_id: string | null;
  charge_id: string | null;
  kind: "bill" | "charge";
  amount_eur: number;
  stripe_session_id: string | null;
  status: string;
};

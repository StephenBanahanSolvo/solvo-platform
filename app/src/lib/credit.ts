import { addMonths, computeLots, type CreditEntry, type Lot } from "./credit-core";
import { db, now, setting, ulid } from "./db";

/**
 * The credit ledger (A4-05, BR-02, BR-05, BR-17, BR-24). Every change is a
 * row; balance and expiry are computed from the rows (src/lib/credit-core.ts).
 */

export type CreditState = { available: number; lots: Lot[]; nextExpiry: { at: number; amount: number } | null };

export async function entries(userId: string): Promise<(CreditEntry & { job_id: string | null; reason: string | null; created_by: string | null })[]> {
  const d = await db();
  const { results } = await d
    .prepare("SELECT * FROM credit_entries WHERE user_id = ? ORDER BY created_at, id")
    .bind(userId)
    .all<CreditEntry & { job_id: string | null; reason: string | null; created_by: string | null }>();
  return results ?? [];
}

export async function creditState(userId: string): Promise<CreditState> {
  const { lots, available } = computeLots(await entries(userId), now());
  const expiring = lots.filter((l) => l.expires_at !== null).sort((a, b) => a.expires_at! - b.expires_at!);
  return {
    available,
    lots,
    nextExpiry: expiring.length ? { at: expiring[0].expires_at!, amount: expiring[0].remaining } : null,
  };
}

/**
 * A month's included credit (BR-02), lasting the rollover period (BR-05).
 * Until a payment gateway exists (stage 8) the office records it when a
 * membership payment arrives; B-12 then does the same automatically.
 */
export async function topupStmt(userId: string, amount: number, by: string | null, reason?: string): Promise<D1PreparedStatement> {
  const months = await setting<number>("credit_rollover_months", 3);
  const t = now();
  const d = await db();
  return d
    .prepare("INSERT INTO credit_entries (id, user_id, kind, amount_eur, expires_at, reason, created_by, created_at) VALUES (?, ?, 'topup', ?, ?, ?, ?, ?)")
    .bind(ulid(), userId, amount, addMonths(t, months), reason ?? null, by, t);
}

/**
 * Remove up to `amount` of credit. Returns the statement and how much it
 * actually takes — never more than is available, so the ledger cannot go
 * negative.
 */
export async function takeStmt(
  userId: string,
  amount: number,
  kind: "deduction" | "forfeit" | "adjustment",
  opts: { jobId?: string | null; by?: string | null; reason?: string | null } = {},
): Promise<{ stmt: D1PreparedStatement | null; taken: number }> {
  const { available } = await creditState(userId);
  const taken = Math.round(Math.min(Math.max(amount, 0), available) * 100) / 100;
  if (taken <= 0) return { stmt: null, taken: 0 };
  const d = await db();
  return {
    taken,
    stmt: d
      .prepare("INSERT INTO credit_entries (id, user_id, kind, amount_eur, job_id, reason, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(ulid(), userId, kind, -taken, opts.jobId ?? null, opts.reason ?? null, opts.by ?? null, now()),
  };
}

/** A positive manual adjustment or refund. No expiry: it is a correction, not a month's allowance. */
export async function giveStmt(userId: string, amount: number, opts: { jobId?: string | null; by?: string | null; reason: string }): Promise<D1PreparedStatement> {
  const d = await db();
  return d
    .prepare("INSERT INTO credit_entries (id, user_id, kind, amount_eur, job_id, reason, created_by, created_at) VALUES (?, ?, 'adjustment', ?, ?, ?, ?, ?)")
    .bind(ulid(), userId, Math.round(amount * 100) / 100, opts.jobId ?? null, opts.reason, opts.by ?? null, now());
}

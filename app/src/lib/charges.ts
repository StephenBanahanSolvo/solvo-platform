import type { User } from "./auth";
import { auditStmt } from "./audit";
import { lisbonDate } from "./availability";
import { giveStmt, takeStmt } from "./credit";
import { db, now, settings, ulid } from "./db";
import { notify } from "./notify";
import { eurExact } from "./rates";

/**
 * Late cancellation, no access, late reschedule and emergency call-out
 * charges (BR-25..BR-30). The rules live here; routes only say what happened.
 */

export type ChargeKind = "late_cancel" | "no_access" | "late_reschedule" | "emergency_callout";

export const CHARGE_WORDS: Record<ChargeKind, string> = {
  late_cancel: "Late cancellation",
  no_access: "No access on arrival",
  late_reschedule: "Late change of time",
  emergency_callout: "Emergency call-out",
};

export async function chargeRules() {
  const s = await settings();
  const n = (v: unknown, f: number) => (Number.isFinite(Number(v)) ? Number(v) : f);
  return {
    windowHours: n(s.late_cancel_hours, 24),
    pct: n(s.late_cancel_pct, 50),
    freePerYear: n(s.free_late_cancels_per_year, 1),
    emergencyCallout: n(s.rate_emergency_callout, 120),
  };
}

/** BR-25: is this start inside the notice window? */
export async function isLate(start: number | null, at = now()): Promise<boolean> {
  if (!start) return false;
  const r = await chargeRules();
  return start - at < r.windowHours * 3600;
}

/** BR-29: has this client already used this calendar year's free late cancellation? */
export async function freeLeft(userId: string): Promise<number> {
  const r = await chargeRules();
  const year = lisbonDate(now()).slice(0, 4);
  const d = await db();
  const used = await d
    .prepare("SELECT COUNT(*) AS n FROM charges WHERE user_id = ? AND status = 'free' AND strftime('%Y', created_at, 'unixepoch') = ?")
    .bind(userId, year)
    .first<{ n: number }>();
  return Math.max(0, r.freePerYear - (used?.n ?? 0));
}

/**
 * What cancelling now would cost (C14-05 preview). `estimate` is the job's
 * estimated cost from its lines.
 */
export async function previewCancel(job: { start: number | null; is_emergency: number; status: string; user_id: string }, estimate: number) {
  const r = await chargeRules();
  if (job.is_emergency && ["Confirmed", "In progress"].includes(job.status)) {
    return { kind: "emergency_callout" as ChargeKind, amount: r.emergencyCallout, free: false };
  }
  if (job.status !== "Confirmed" || !(await isLate(job.start))) return null;
  const amount = Math.round(((estimate * r.pct) / 100) * 100) / 100;
  if (amount <= 0) return null;
  return { kind: "late_cancel" as ChargeKind, amount, free: (await freeLeft(job.user_id)) > 0 };
}

/**
 * Record a charge and settle what can be settled: the free one if unused
 * (except emergency call-outs, BR-28), then members' credit (BR-26), and the
 * rest is `due` — collected by hand until stage 8 adds payment links.
 */
export async function applyCharge(opts: {
  client: { id: string; is_member: number };
  jobId: string;
  jobName: string;
  kind: ChargeKind;
  amount: number;
  by: User | null;
}): Promise<{ status: string; fromCredit: number; due: number }> {
  const d = await db();
  const id = ulid();
  const t = now();
  const canBeFree = opts.kind !== "emergency_callout";
  if (canBeFree && (await freeLeft(opts.client.id)) > 0) {
    await d.batch([
      d
        .prepare("INSERT INTO charges (id, user_id, job_id, kind, amount_eur, status, created_by, settled_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'free', ?, ?, ?, ?)")
        .bind(id, opts.client.id, opts.jobId, opts.kind, opts.amount, opts.by?.id ?? null, t, t, t),
      await auditStmt(opts.by, "charge", id, "free", { job: opts.jobId, kind: opts.kind, amount: opts.amount }),
    ]);
    await notify({ kind: "client", userId: opts.client.id }, {
      kind: "charge",
      title: `${CHARGE_WORDS[opts.kind]} — no charge this time`,
      body: `${opts.jobName}: this would normally cost ${eurExact(opts.amount)}. It is your free late change for this year, so there is nothing to pay.`,
      link: `/jobs/${opts.jobId}`,
      jobId: opts.jobId,
    });
    return { status: "free", fromCredit: 0, due: 0 };
  }

  let fromCredit = 0;
  const stmts: D1PreparedStatement[] = [];
  if (opts.client.is_member) {
    const take = await takeStmt(opts.client.id, opts.amount, "deduction", { jobId: opts.jobId, by: opts.by?.id, reason: CHARGE_WORDS[opts.kind] });
    if (take.stmt) stmts.push(take.stmt);
    fromCredit = take.taken;
  }
  const due = Math.round((opts.amount - fromCredit) * 100) / 100;
  const status = due > 0 ? "due" : "settled";
  stmts.push(
    d
      .prepare(
        `INSERT INTO charges (id, user_id, job_id, kind, amount_eur, from_credit_eur, due_eur, status, created_by, settled_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(id, opts.client.id, opts.jobId, opts.kind, opts.amount, fromCredit, due, status, opts.by?.id ?? null, status === "settled" ? t : null, t, t),
    await auditStmt(opts.by, "charge", id, "apply", { job: opts.jobId, kind: opts.kind, amount: opts.amount, fromCredit, due }),
  );
  await d.batch(stmts);
  await notify({ kind: "client", userId: opts.client.id }, {
    kind: "charge",
    title: `${CHARGE_WORDS[opts.kind]} charge — ${opts.jobName}`,
    body: `A ${CHARGE_WORDS[opts.kind].toLowerCase()} charge of ${eurExact(opts.amount)} applies.${fromCredit ? ` ${eurExact(fromCredit)} has been taken from your credit.` : ""}${due ? ` ${eurExact(due)} is still to pay; Solvo will send you how.` : ""}`,
    link: `/jobs/${opts.jobId}`,
    jobId: opts.jobId,
  });
  return { status, fromCredit, due };
}

/** BR-30: the office waives a charge. Any credit it took is given back. */
export async function waiveCharge(chargeId: string, by: User, reason: string): Promise<boolean> {
  const d = await db();
  const c = await d
    .prepare("SELECT c.*, j.name AS job_name FROM charges c LEFT JOIN jobs j ON j.id = c.job_id WHERE c.id = ?")
    .bind(chargeId)
    .first<{ id: string; user_id: string; job_id: string | null; kind: ChargeKind; amount_eur: number; from_credit_eur: number; status: string; job_name: string | null }>();
  if (!c || !["due", "settled", "collected"].includes(c.status)) return false;
  const t = now();
  const stmts: D1PreparedStatement[] = [
    d.prepare("UPDATE charges SET status = 'waived', reason = ?, settled_at = ?, updated_at = ? WHERE id = ?").bind(reason, t, t, chargeId),
    await auditStmt(by, "charge", chargeId, "waive", { reason, refundCredit: c.from_credit_eur }),
  ];
  if (c.from_credit_eur > 0) stmts.push(await giveStmt(c.user_id, c.from_credit_eur, { jobId: c.job_id, by: by.id, reason: `Refund: ${CHARGE_WORDS[c.kind]} waived` }));
  await d.batch(stmts);
  await notify({ kind: "client", userId: c.user_id }, {
    kind: "charge_waived",
    title: `Charge waived${c.job_name ? ` — ${c.job_name}` : ""}`,
    body: `Solvo has waived the ${CHARGE_WORDS[c.kind].toLowerCase()} charge of ${eurExact(c.amount_eur)}.${c.from_credit_eur ? ` ${eurExact(c.from_credit_eur)} is back in your credit.` : ""}`,
    link: c.job_id ? `/jobs/${c.job_id}` : "/dashboard",
    jobId: c.job_id,
  });
  return true;
}

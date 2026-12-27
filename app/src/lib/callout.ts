import { lisbonDate, lisbonToUnix } from "./availability";
import { db, settings } from "./db";

/**
 * BR-04: the call-out fee counts once per job (BR-43). Members get up to
 * `callout_waivers_per_month` waived each calendar month, counted per job,
 * not per day; they see how many they have left. Non-members always pay it.
 * Emergencies carry the emergency call-out instead (BR-09), never waived.
 *
 * The count is DERIVED from job lines — a waived call-out is a call-out line
 * at €0 on a live job that month — so a declined or cancelled proposal gives
 * its waiver back automatically.
 */

function monthBounds(at: number): [number, number] {
  const ym = lisbonDate(at).slice(0, 7);
  const [y, m] = ym.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return [lisbonToUnix(`${ym}-01`, "00:00"), lisbonToUnix(`${next}-01`, "00:00")];
}

export async function waiversUsed(userId: string, at: number, exceptJobId = ""): Promise<number> {
  const [from, to] = monthBounds(at);
  const d = await db();
  const r = await d
    .prepare(
      `SELECT COUNT(DISTINCT j.id) AS n
         FROM job_lines l JOIN jobs j ON j.id = l.job_id
        WHERE j.user_id = ? AND j.id != ? AND l.type_key = 'callout' AND COALESCE(l.quote_eur, 0) = 0
          AND j.status NOT IN ('Cancelled','Draft')
          AND COALESCE(j.confirmed_start, j.proposed_start) >= ? AND COALESCE(j.confirmed_start, j.proposed_start) < ?`,
    )
    .bind(userId, exceptJobId, from, to)
    .first<{ n: number }>();
  return r?.n ?? 0;
}

export async function waiverAllowance(): Promise<number> {
  const s = await settings();
  const n = Number(s.callout_waivers_per_month);
  return Number.isFinite(n) ? n : 3;
}

export async function waiversLeft(userId: string, at: number): Promise<number> {
  return Math.max(0, (await waiverAllowance()) - (await waiversUsed(userId, at)));
}

/** The call-out line for a job starting at `start`. */
export async function calloutLine(client: { id: string; is_member: number }, start: number, jobId: string) {
  const s = await settings();
  const fee = Number(s.rate_callout_nonmember);
  const amount = Number.isFinite(fee) ? fee : 40;
  if (client.is_member) {
    const allowance = await waiverAllowance();
    const used = await waiversUsed(client.id, start, jobId);
    if (used < allowance) {
      return {
        type_key: "callout",
        type_label: "Call-out",
        description: `Free for Solvo Plus — ${used + 1} of ${allowance} this month`,
        mode: "quote" as const,
        hours: null,
        rate_eur: null,
        quote_eur: 0,
      };
    }
    return { type_key: "callout", type_label: "Call-out", description: `This month's ${allowance} free call-outs are used`, mode: "quote" as const, hours: null, rate_eur: null, quote_eur: amount };
  }
  return { type_key: "callout", type_label: "Call-out", description: null, mode: "quote" as const, hours: null, rate_eur: null, quote_eur: amount };
}

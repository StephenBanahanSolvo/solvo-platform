import { heldMinutesSql, heldStartSql, OPEN_JOB_FOR_VISITS } from "@/lib/holds";
import { db, setting, settings } from "./db";
import { jobTypes, type JobType } from "./jobtypes";
import { responseDeadline } from "./jobs";
import { hourlyRate, rates, type Rates } from "./rates";

/**
 * Pricing and timing for proposals (A2-02..05, BR-31..34, BR-42/43). Pure
 * enough to reason about; the routes only gather form input and call these.
 */

export async function deadlineSettings() {
  const s = await settings();
  const n = (v: unknown, f: number) => (Number.isFinite(Number(v)) ? Number(v) : f);
  return { cutoffHours: n(s.response_cutoff_hours, 24) };
}

export async function deadlineFor(sentAt: number, start: number): Promise<number> {
  return responseDeadline(sentAt, start, await deadlineSettings());
}

/** A4-10 / A9-04: a client's per-pricing-kind rate overrides. */
export async function clientOverrides(userId: string): Promise<Partial<Record<"handyman" | "trade", number>>> {
  const d = await db();
  const { results } = await d
    .prepare("SELECT pricing, rate_eur FROM client_rates WHERE user_id = ?")
    .bind(userId)
    .all<{ pricing: "handyman" | "trade"; rate_eur: number }>();
  const out: Partial<Record<"handyman" | "trade", number>> = {};
  for (const r of results ?? []) out[r.pricing] = r.rate_eur;
  return out;
}

export type PricedType = JobType & { rate: number | null };

/** Every job type with this client's hourly rate (null = always a quote). Emergency rates replace them (BR-09). */
export async function pricedTypes(
  client: { id: string; is_member: number },
  emergency = false,
): Promise<{ types: PricedType[]; rates: Rates; overrides: Partial<Record<"handyman" | "trade", number>> }> {
  const [types, r, overrides] = await Promise.all([jobTypes(), rates(), clientOverrides(client.id)]);
  return {
    rates: r,
    overrides,
    types: types.map((t) => ({
      ...t,
      rate: emergency && t.pricing !== "quote" ? r.emergencyHourly : hourlyRate(r, t.pricing, !!client.is_member, overrides),
    })),
  };
}

/**
 * A5-05: other jobs holding time that overlaps [start, start+minutes). The
 * job being proposed is excluded, so revising a proposal is not a clash with
 * itself.
 */
export async function clashes(
  start: number,
  minutes: number,
  exceptJobId: string,
): Promise<{ id: string; name: string; status: string; start: number }[]> {
  const d = await db();
  const slot = await setting<number>("slot_minutes", 60);
  const end = start + minutes * 60;
  const { results } = await d
    .prepare(
      `SELECT id, name, status, ${heldStartSql()} AS start, ${heldMinutesSql("?1")} AS dur
         FROM jobs
        WHERE status IN ('Requested','Proposed','Confirmed','In progress') AND id != ?2
          AND ${heldStartSql()} IS NOT NULL`,
    )
    .bind(slot, exceptJobId)
    .all<{ id: string; name: string; status: string; start: number; dur: number }>();
  // BR-58: other jobs' later visits hold their time too (agreed or proposed).
  const { results: visits } = await d
    .prepare(
      `SELECT j.id, j.name, CASE v.status WHEN 'proposed' THEN 'Proposed' ELSE j.status END AS status, v.start
         FROM job_visits v JOIN jobs j ON j.id = v.job_id
        WHERE v.job_id != ? AND ${OPEN_JOB_FOR_VISITS}
          AND v.start < ? AND v.start + v.duration_min * 60 > ?`,
    )
    .bind(exceptJobId, end, start)
    .all<{ id: string; name: string; status: string; start: number }>();
  return [...(results ?? []).filter((j) => j.start < end && j.start + j.dur * 60 > start), ...(visits ?? [])];
}

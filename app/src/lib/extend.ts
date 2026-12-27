import { heldMinutesSql, heldStartSql, OPEN_JOB_FOR_VISITS } from "@/lib/holds";
import { blockedBetween, blockedWords } from "./blocked";
import { db, setting } from "./db";
import { lisbonDate } from "./availability";

/**
 * A6-13, A6-14, BR-47: what an extension does to the rest of the day.
 *
 * Only confirmed bookings are moved, each to start when the one before it
 * now ends, for as long as they still overlap. Proposals, requests and other
 * jobs' extra visits in the way are reported as clashes for the office,
 * never moved: they are not firm bookings, or not this client's.
 */
export type Move = { id: string; name: string; user_id: string; client_name: string | null; email: string; from: number; to: number; dur: number };
export type Clash = { id: string; name: string; status: string; start: number; end: number };

export async function planExtension(job: { id: string; confirmed_start: number | null; duration_min: number | null }, newEnd: number) {
  const d = await db();
  const slot = await setting<number>("slot_minutes", 60);
  const start = job.confirmed_start!;
  const dayEnd = start + 24 * 3600;
  const { results } = await d
    .prepare(
      `SELECT j.id, j.name, j.status, j.user_id, u.name AS client_name, u.email,
              COALESCE(j.confirmed_start, j.proposed_start, j.requested_start) AS start, j.duration_min AS dur
         FROM jobs j JOIN users u ON u.id = j.user_id
        WHERE j.id != ? AND j.status IN ('Requested','Proposed','Confirmed')
          AND COALESCE(j.confirmed_start, j.proposed_start, j.requested_start) >= ?
          AND COALESCE(j.confirmed_start, j.proposed_start, j.requested_start) < ?
        ORDER BY start`,
    )
    .bind(job.id, start, dayEnd)
    .all<{ id: string; name: string; status: string; user_id: string; client_name: string | null; email: string; start: number; dur: number | null }>();
  const others = (results ?? []).filter((o) => lisbonDate(o.start) === lisbonDate(start));

  const moves: Move[] = [];
  let cursor = newEnd;
  for (const o of others.filter((o) => o.status === "Confirmed")) {
    if (o.start >= cursor) break;
    const dur = o.dur ?? slot;
    moves.push({ id: o.id, name: o.name, user_id: o.user_id, client_name: o.client_name, email: o.email, from: o.start, to: cursor, dur });
    cursor += dur * 60;
  }
  const clashes: Clash[] = others
    .filter((o) => o.status !== "Confirmed")
    .map((o) => ({ id: o.id, name: o.name, status: o.status, start: o.start, end: o.start + (o.dur ?? slot) * 60 }))
    .filter((o) => o.start < cursor && o.end > start);
  const { results: visits } = await d
    .prepare(
      `SELECT v.job_id AS id, j.name, j.status, v.start, v.start + v.duration_min * 60 AS end
         FROM job_visits v JOIN jobs j ON j.id = v.job_id
        WHERE v.job_id != ? AND v.start < ? AND v.start + v.duration_min * 60 > ?`,
    )
    .bind(job.id, cursor, start)
    .all<Clash>();
  return { moves, clashes: [...clashes, ...(visits ?? [])] };
}

/** A6-13: does [start, end) overlap any held time (bookings, holds, visits)? */
export async function busyBetween(start: number, end: number, exceptJob: string) {
  const d = await db();
  const slot = await setting<number>("slot_minutes", 60);
  const { results } = await d
    .prepare(
      `SELECT name FROM jobs
        WHERE id != ?1 AND status IN ('Requested','Proposed','Confirmed','In progress')
          AND ${heldStartSql()} < ?3
          AND ${heldStartSql()} + ${heldMinutesSql("?4")} * 60 > ?2
       UNION ALL
       SELECT j.name FROM job_visits v JOIN jobs j ON j.id = v.job_id
        WHERE v.job_id != ?1 AND ${OPEN_JOB_FOR_VISITS} AND v.start < ?3 AND v.start + v.duration_min * 60 > ?2`,
    )
    .bind(exceptJob, start, end, slot)
    .all<{ name: string }>();
  // A5-08, A5-09: blocked time and Google Calendar busy time count too.
  const blocked = (await blockedBetween(start, end)).map(blockedWords);
  return [...(results ?? []).map((r) => r.name), ...blocked];
}

export async function visitsFor(jobId: string) {
  const d = await db();
  const { results } = await d
    .prepare("SELECT id, start, duration_min FROM job_visits WHERE job_id = ? AND status = 'booked' ORDER BY start")
    .bind(jobId)
    .all<{ id: string; start: number; duration_min: number }>();
  return results ?? [];
}

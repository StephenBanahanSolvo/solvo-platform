/**
 * BR-16: which time a job holds in the calendar, as SQL over the jobs table.
 * One definition for client booking (slotsForRange), the office clash check
 * (A5-05) and on-site extensions (A6-13), so a waiting booking is blocked the
 * same way everywhere:
 *  - Requested: the client's preferred time, for their guide length (C17-03);
 *  - Proposed: the proposed time (a tentative hold, A2-04);
 *  - Confirmed / In progress: the agreed time.
 * A job with no length yet holds one slot.
 */
export const HOLDING_STATUSES = ["Requested", "Proposed", "Confirmed", "In progress"] as const;

export function heldStartSql(a = ""): string {
  const p = a ? `${a}.` : "";
  return `CASE ${p}status
    WHEN 'Requested' THEN COALESCE(${p}requested_start, ${p}proposed_start, ${p}confirmed_start)
    WHEN 'Proposed' THEN COALESCE(${p}proposed_start, ${p}confirmed_start, ${p}requested_start)
    ELSE COALESCE(${p}confirmed_start, ${p}proposed_start, ${p}requested_start) END`;
}

/** Minutes held; `slotParam` is the SQL placeholder carrying slot_minutes. */
export function heldMinutesSql(slotParam: string, a = ""): string {
  const p = a ? `${a}.` : "";
  return `COALESCE(${p}duration_min, ${p}client_estimate_min, ${slotParam})`;
}

/** Later visits hold time while their job is still open (booked or proposed). */
export const OPEN_JOB_FOR_VISITS = "j.status IN ('Requested','Proposed','Confirmed','In progress')";

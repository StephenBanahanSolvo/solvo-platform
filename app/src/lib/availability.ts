import { dayDateTime, dmy, hm } from "@/lib/dates";
import { heldMinutesSql, heldStartSql, OPEN_JOB_FOR_VISITS } from "@/lib/holds";
import { blockedBetween } from "./blocked";
import { db, setting } from "./db";

/**
 * Slots are DERIVED, never stored (Critical Rule 8): working-hour rules for
 * the weekday, minus blocked dates, minus jobs that already hold the time,
 * minus anything in the past. A crash, a restart or a half-finished booking
 * cannot leave a stale queue behind, because there is no queue.
 */

export type Slot = { startUnix: number; label: string };

/** Europe/Lisbon offset in seconds for a given instant (0 or +3600). */
function lisbonOffset(atUnix: number): number {
  const d = new Date(atUnix * 1000);
  const utc = new Date(d.toLocaleString("en-US", { timeZone: "UTC" }));
  const lis = new Date(d.toLocaleString("en-US", { timeZone: "Europe/Lisbon" }));
  return Math.round((lis.getTime() - utc.getTime()) / 1000);
}

/** 'YYYY-MM-DD' + 'HH:MM' in Europe/Lisbon -> unix seconds. */
export function lisbonToUnix(date: string, time: string): number {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const naive = Date.UTC(y, m - 1, d, hh, mm, 0) / 1000;
  // Offset depends on the instant, which depends on the offset; one correction
  // pass is enough outside the single ambiguous hour at a DST boundary.
  return naive - lisbonOffset(naive);
}

export function formatSlot(unix: number): string {
  return dayDateTime(unix, false);
}

export function formatDateLong(unix: number): string {
  return dayDateTime(unix, true);
}

/** "07/10/2026" — for a date where the time of day is noise (X-22). */
export function formatDay(unix: number): string {
  return dmy(unix);
}

/** 'YYYY-MM-DD' for an instant, in Lisbon. */
export function lisbonDate(unix: number): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Lisbon",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(unix * 1000));
}

function weekdayOf(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export async function slotsForRange(
  days: number,
  fromUnix?: number,
): Promise<{ date: string; slots: Slot[] }[]> {
  // Default here rather than at the call site: React's purity rule forbids
  // Date.now() during render, and the slot list is time-dependent by nature.
  const from = fromUnix ?? Math.floor(Date.now() / 1000);
  const d = await db();
  const slotMinutes = await setting<number>("slot_minutes", 60);

  const [rulesRes, blockedList, jobsRes, visitsRes] = await Promise.all([
    d
      .prepare(
        "SELECT weekday, start_time, end_time FROM availability_rules WHERE active = 1",
      )
      .all<{ weekday: number; start_time: string; end_time: string }>(),
    // BR-16, A5-08, A5-09: own blocks and Google Calendar busy time.
    blockedBetween(from - 86400, from + (days + 1) * 86400),
    d
      .prepare(
        `SELECT ${heldStartSql()} AS start, ${heldMinutesSql("?1")} AS minutes FROM jobs
          WHERE status IN ('Requested','Proposed','Confirmed','In progress')`,
      )
      .bind(slotMinutes)
      .all<{ start: number | null; minutes: number }>(),
    // A6-13, BR-58: later visits (booked or waiting for the client) hold their time while the job is open.
    d
      .prepare(
        `SELECT v.start, v.duration_min FROM job_visits v JOIN jobs j ON j.id = v.job_id
          WHERE ${OPEN_JOB_FOR_VISITS} AND v.start + v.duration_min * 60 > ?`,
      )
      .bind(from)
      .all<{ start: number; duration_min: number }>(),
  ]);

  const rules = rulesRes.results ?? [];
  const jobs = jobsRes.results ?? [];

  // Taken intervals, in unix seconds.
  const taken = jobs
    .map((j) => (j.start ? ([j.start, j.start + j.minutes * 60] as const) : null))
    .filter((x): x is readonly [number, number] => x !== null)
    .concat((visitsRes.results ?? []).map((v) => [v.start, v.start + v.duration_min * 60] as const));

  const out: { date: string; slots: Slot[] }[] = [];
  const nowUnix = Math.floor(Date.now() / 1000);

  for (let i = 0; i < days; i++) {
    const dayUnix = from + i * 86400;
    const dateStr = lisbonDate(dayUnix);
    const wd = weekdayOf(dateStr);

    const dayRules = rules.filter((r) => r.weekday === wd);
    if (!dayRules.length) continue;


    const slots: Slot[] = [];
    for (const rule of dayRules) {
      const startU = lisbonToUnix(dateStr, rule.start_time);
      const endU = lisbonToUnix(dateStr, rule.end_time);
      for (let t = startU; t + slotMinutes * 60 <= endU; t += slotMinutes * 60) {
        const slotEnd = t + slotMinutes * 60;
        if (t <= nowUnix) continue;
        const blocked = blockedList.some((b) => t < b.end && slotEnd > b.start);
        if (blocked) continue;
        const busy = taken.some(([s, e]) => t < e && slotEnd > s);
        if (busy) continue;
        slots.push({ startUnix: t, label: formatSlot(t) });
      }
    }
    if (slots.length) out.push({ date: dateStr, slots });
  }

  return out;
}

/** Re-checked at write time: the list a client saw may be seconds stale. */
export async function slotIsFree(startUnix: number): Promise<boolean> {
  const all = await slotsForRange(90);
  return all.some((d) => d.slots.some((s) => s.startUnix === startUnix));
}

/** 'HH:MM' for an instant, in Lisbon. */
export function lisbonTime(unix: number): string {
  return hm(unix);
}

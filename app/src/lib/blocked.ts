import { lisbonToUnix } from "./availability";
import { db } from "./db";

/**
 * BR-16, A5-08, A5-09: time Steve is not available apart from jobs — his
 * own blocks (one day or several, whole days or from a time to a time) and
 * busy time from his Google Calendar. One reader, used by the client slot
 * picker, proposal and visit checks, and the admin calendar.
 */
export type Blocked = { start: number; end: number; kind: "block" | "google"; label: string | null; allDay: boolean };

export function nextDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

/** A block's span in unix seconds. */
export function blockSpan(b: { date: string; end_date: string | null; start_time: string | null; end_time: string | null }): [number, number] {
  const last = b.end_date && b.end_date > b.date ? b.end_date : b.date;
  const start = lisbonToUnix(b.date, b.start_time || "00:00");
  const end = b.end_time ? lisbonToUnix(last, b.end_time) : lisbonToUnix(nextDate(last), "00:00");
  return [start, end];
}

export async function blockedBetween(from: number, to: number): Promise<Blocked[]> {
  const d = await db();
  const [blocks, busy] = await Promise.all([
    d
      .prepare("SELECT date, end_date, start_time, end_time, reason FROM availability_blocks WHERE COALESCE(end_date, date) >= date(?, 'unixepoch', '-1 day')")
      .bind(from)
      .all<{ date: string; end_date: string | null; start_time: string | null; end_time: string | null; reason: string | null }>(),
    d
      .prepare("SELECT start, end, all_day, summary FROM calendar_busy WHERE start < ? AND end > ?")
      .bind(to, from)
      .all<{ start: number; end: number; all_day: number; summary: string | null }>(),
  ]);
  const out: Blocked[] = [];
  for (const b of blocks.results ?? []) {
    const [s, e] = blockSpan(b);
    if (s < to && e > from) out.push({ start: s, end: e, kind: "block", label: b.reason, allDay: !b.start_time && !b.end_time });
  }
  for (const b of busy.results ?? []) out.push({ start: b.start, end: b.end, kind: "google", label: b.summary, allDay: !!b.all_day });
  return out.sort((a, b) => a.start - b.start);
}

/** Words for one blocked stretch, for staff (titles are never shown to clients). */
export function blockedWords(b: Blocked): string {
  return b.kind === "google" ? `busy in your Google Calendar${b.label ? ` (${b.label})` : ""}` : `blocked${b.label ? ` (${b.label})` : ""}`;
}

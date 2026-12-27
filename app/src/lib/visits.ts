import { dayDate, hm } from "@/lib/dates";
import { db, now, ulid } from "./db";

/**
 * A2-22, A2-23, C14-19, C14-20, BR-58: jobs over several visits.
 *
 * The first visit is the job row itself (confirmed_start, else proposed_start,
 * and duration_min). Every later visit is a job_visits row: 'booked' once it
 * is agreed (approved by the client, or added on site under A6-13) or
 * 'proposed' while it waits for the client's answer. Proposed visits hold
 * their time like a proposal does. The job keeps one call-out and one bill.
 */
export type Visit = {
  /** null for the first visit, which lives on the job row. */
  id: string | null;
  start: number;
  duration_min: number;
  status: "booked" | "proposed";
  done: boolean;
  /** A2-24: a proposed move names the visit it replaces (a job_visits id, or "first"). */
  replaces: string | null;
};

export async function listVisits(job: {
  id: string;
  status: string;
  confirmed_start: number | null;
  proposed_start: number | null;
  duration_min: number | null;
}): Promise<Visit[]> {
  const d = await db();
  const t = now();
  // A rescheduled job (Confirmed → Proposed) keeps its old confirmed_start until accepted.
  const first = job.status === "Proposed" ? (job.proposed_start ?? job.confirmed_start) : (job.confirmed_start ?? job.proposed_start);
  const { results } = await d
    .prepare("SELECT id, start, duration_min, status, replaces FROM job_visits WHERE job_id = ? ORDER BY start")
    .bind(job.id)
    .all<{ id: string; start: number; duration_min: number; status: string; replaces: string | null }>();
  const out: Visit[] = [];
  if (first) {
    const dur = job.duration_min ?? 60;
    out.push({
      id: null,
      start: first,
      duration_min: dur,
      status: job.status === "Proposed" || !job.confirmed_start ? "proposed" : "booked",
      done: first + dur * 60 <= t && !["Proposed", "Requested", "Draft"].includes(job.status),
      replaces: null,
    });
  }
  for (const v of results ?? []) {
    const status = v.status === "proposed" ? "proposed" : "booked";
    out.push({
      id: v.id,
      start: v.start,
      duration_min: v.duration_min,
      status,
      done: status === "booked" && v.start + v.duration_min * 60 <= t,
      replaces: status === "proposed" ? v.replaces : null,
    });
  }
  return out.sort((a, b) => a.start - b.start);
}

/** C14-19, C8: the next visit still to come (or under way), for lists and the dashboard. */
export async function nextVisitStarts(jobIds: string[]): Promise<Map<string, number>> {
  const m = new Map<string, number>();
  if (!jobIds.length) return m;
  const d = await db();
  const t = now();
  const { results } = await d
    .prepare(
      `SELECT job_id, MIN(start) AS start FROM job_visits
        WHERE job_id IN (${jobIds.map(() => "?").join(",")}) AND status = 'booked' AND start + duration_min * 60 > ?
        GROUP BY job_id`,
    )
    .bind(...jobIds, t)
    .all<{ job_id: string; start: number }>();
  for (const r of results ?? []) m.set(r.job_id, r.start);
  return m;
}

/** A2-23: drop a set of more visits that is no longer wanted (declined, expired, job finished). */
export async function dropPendingSet(jobId: string): Promise<void> {
  const d = await db();
  await d.batch([
    d.prepare("DELETE FROM job_visits WHERE job_id = ? AND status = 'proposed'").bind(jobId),
    d.prepare("DELETE FROM job_lines WHERE job_id = ? AND pending = 1").bind(jobId),
    d
      .prepare(
        "UPDATE jobs SET visits_proposed_at = NULL, visits_deadline = NULL, visits_note = NULL, visits_changes_note = NULL, visits_changes_at = NULL WHERE id = ?",
      )
      .bind(jobId),
  ]);
}

/**
 * Called by transition() after every status change, so the visits follow the
 * job whichever route moved it.
 *  - Proposed → Confirmed: the client approved every visit in the proposal (A2-22).
 *  - → Cancelled: BR-58, every visit still to come goes, and any pending set.
 *  - → Proposed (revised or rescheduled): the route writes the new visits itself.
 *  - → Under review: the work is finished; an unanswered set of more visits lapses.
 */
export async function visitsFollowStatus(jobId: string, from: string, to: string): Promise<void> {
  const d = await db();
  if (from === "Proposed" && to === "Confirmed") {
    await d.prepare("UPDATE job_visits SET status = 'booked' WHERE job_id = ? AND status = 'proposed'").bind(jobId).run();
  } else if (to === "Cancelled") {
    await cancelVisitInvites(jobId);
    await d.prepare("DELETE FROM job_visits WHERE job_id = ? AND start > ?").bind(jobId, now()).run();
    await dropPendingSet(jobId);
  } else if (to === "Under review") {
    await dropPendingSet(jobId);
  }
}

/**
 * C14-03: withdraw the invitations already sent for the booked visits still to
 * come, before those visits are deleted (cancelled, or replaced by a new proposal).
 */
export async function cancelVisitInvites(jobId: string, onlyIds?: string[]): Promise<void> {
  const d = await db();
  const { results: booked } = await d
    .prepare(
      `SELECT v.id, v.start, v.duration_min, j.name, u.email, u.name AS client_name
         FROM job_visits v JOIN jobs j ON j.id = v.job_id JOIN users u ON u.id = j.user_id
        WHERE v.job_id = ? AND v.status = 'booked' AND v.start > ?`,
    )
    .bind(jobId, now())
    .all<{ id: string; start: number; duration_min: number; name: string; email: string; client_name: string | null }>();
  if (booked?.length) {
    const { sendInvite } = await import("./email");
    const t = now();
    for (const v of booked.filter((b) => !onlyIds || onlyIds.includes(b.id)))
      await sendInvite({
        to: v.email,
        attendees: [{ email: v.email, name: v.client_name ?? undefined }],
        subject: `Cancelled — ${v.name}`,
        method: "CANCEL",
        uid: `visit-${v.id}@solvohome.com`,
        sequence: Math.floor(t / 60),
        summary: `Solvo — ${v.name}`,
        dtstart: new Date(v.start * 1000),
        dtend: new Date((v.start + v.duration_min * 60) * 1000),
        template: "visit-cancelled",
        relatedId: jobId,
        text: `The visit for ${v.name} is cancelled.\n\nSolvo Home Services`,
      });
  }
}

/** C14-19: "Tuesday 15/12/2026, 09:00 to 13:00" (Lisbon time, X-22). */
export function visitWhen(v: { start: number; duration_min: number }): string {
  const day = (t: number) => dayDate(t, true);
  const time = (t: number) => hm(t);
  return `${day(v.start)}, ${time(v.start)} to ${time(v.start + v.duration_min * 60)}`;
}

/**
 * A2-22, A2-23: the extra visits typed on a form, as visit_date_N, visit_time_N
 * and visit_len_N for N from 0 to visit_count - 1. Blank rows are skipped.
 * Returns the visits in date order, or the first problem found.
 */
export function parseVisitRows(
  form: FormData,
  toUnix: (date: string, time: string) => number,
  opts: { firstLabel: number; notBefore: number },
): { visits: { start: number; duration_min: number }[] } | { error: string } {
  const s = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v.trim() : "";
  };
  const count = Math.min(Number(s("visit_count")) || 0, 30);
  const visits: { start: number; duration_min: number }[] = [];
  for (let i = 0; i < count; i++) {
    const date = s(`visit_date_${i}`);
    const time = s(`visit_time_${i}`);
    const lenRaw = s(`visit_len_${i}`);
    if (!date && !time && !lenRaw) continue;
    const label = `Visit ${opts.firstLabel + visits.length}`;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return { error: `${label}: give a date and a start time.` };
    const len = Math.round(Number(lenRaw));
    if (!Number.isFinite(len) || len < 15 || len > 24 * 60) return { error: `${label}: give its length in minutes (15 to 1440).` };
    const start = toUnix(date, time);
    if (start < opts.notBefore) return { error: `${label}: that start time is in the past.` };
    visits.push({ start, duration_min: len });
  }
  visits.sort((a, b) => a.start - b.start);
  for (let i = 1; i < visits.length; i++)
    if (visits[i].start < visits[i - 1].start + visits[i - 1].duration_min * 60) return { error: "Two of the visits overlap." };
  return { visits };
}

/**
 * C14-03, BR-58: a calendar invitation for each later visit, with its own
 * event id so each sits in the client's calendar on its day.
 */
export async function inviteVisits(
  jobId: string,
  jobName: string,
  to: { email: string; name: string | null },
  visitIds: string[] | "booked",
): Promise<void> {
  const { sendInvite } = await import("./email");
  const { formatDateLong } = await import("./availability");
  const d = await db();
  const { results } = await d
    .prepare("SELECT id, start, duration_min FROM job_visits WHERE job_id = ? AND status = 'booked' AND start > ? ORDER BY start")
    .bind(jobId, now())
    .all<{ id: string; start: number; duration_min: number }>();
  const t = now();
  for (const v of (results ?? []).filter((v) => visitIds === "booked" || visitIds.includes(v.id))) {
    await sendInvite({
      to: to.email,
      attendees: [{ email: to.email, name: to.name ?? undefined }],
      subject: `Booked — ${jobName}, ${formatDateLong(v.start)}`,
      method: "REQUEST",
      uid: `visit-${v.id}@solvohome.com`,
      sequence: Math.floor(t / 60),
      summary: `Solvo — ${jobName}`,
      description: `Reference: ${jobName}`,
      dtstart: new Date(v.start * 1000),
      dtend: new Date((v.start + v.duration_min * 60) * 1000),
      template: "visit-confirmed",
      relatedId: jobId,
      text: `A visit for ${jobName} is booked.\n\n  When:     ${formatDateLong(v.start)}\n\nA calendar invitation is attached.\n\nSolvo Home Services`,
    });
  }
}

/** A2-24: the key a move uses for a visit: its job_visits id, or "first". */
export const visitKey = (v: { id: string | null }) => v.id ?? "first";

/**
 * A2-24: what the office should look at before moving visits, without
 * blocking it. Compares the booked visits as they are with the same visits
 * after the move: a different order, or a smaller gap between two visits
 * that stay next to each other (drying and curing times are Steve's call).
 */
export function moveWarnings(
  before: { key: string; start: number; duration_min: number }[],
  after: { key: string; start: number; duration_min: number }[],
): string[] {
  const order = (xs: typeof before) => [...xs].sort((a, b) => a.start - b.start);
  const b = order(before);
  const a = order(after);
  const out: string[] = [];
  if (b.map((x) => x.key).join() !== a.map((x) => x.key).join()) out.push("the visits would happen in a different order");
  const gapsBefore = new Map<string, number>();
  for (let i = 1; i < b.length; i++) gapsBefore.set(`${b[i - 1].key}>${b[i].key}`, b[i].start - (b[i - 1].start + b[i - 1].duration_min * 60));
  for (let i = 1; i < a.length; i++) {
    const was = gapsBefore.get(`${a[i - 1].key}>${a[i].key}`);
    const now = a[i].start - (a[i - 1].start + a[i - 1].duration_min * 60);
    if (was !== undefined && now < was) {
      out.push("two visits would come closer together than before");
      break;
    }
  }
  return out;
}

/**
 * A2-24, C14-20: once the client approves, each proposed move takes the place
 * of the visit it replaces. A later visit keeps its id, so its calendar
 * invitation is updated rather than doubled. Returns what moved, for the
 * invitations: "first" and/or job_visits ids.
 */
export async function applyMoves(jobId: string): Promise<{ first: boolean; ids: string[] }> {
  const d = await db();
  const { results } = await d
    .prepare("SELECT id, start, duration_min, replaces FROM job_visits WHERE job_id = ? AND status = 'proposed' AND replaces IS NOT NULL")
    .bind(jobId)
    .all<{ id: string; start: number; duration_min: number; replaces: string }>();
  const moved = { first: false, ids: [] as string[] };
  const stmts = [];
  for (const m of results ?? []) {
    if (m.replaces === "first") {
      stmts.push(d.prepare("UPDATE jobs SET confirmed_start = ?, duration_min = ? WHERE id = ?").bind(m.start, m.duration_min, jobId));
      stmts.push(d.prepare("DELETE FROM job_visits WHERE id = ?").bind(m.id));
      moved.first = true;
      continue;
    }
    const old = await d.prepare("SELECT id FROM job_visits WHERE id = ? AND job_id = ? AND status = 'booked'").bind(m.replaces, jobId).first<{ id: string }>();
    if (old) {
      stmts.push(d.prepare("UPDATE job_visits SET start = ?, duration_min = ? WHERE id = ?").bind(m.start, m.duration_min, old.id));
      stmts.push(d.prepare("DELETE FROM job_visits WHERE id = ?").bind(m.id));
      moved.ids.push(old.id);
    } else {
      // The visit it replaced is gone: book the new time as it stands.
      stmts.push(d.prepare("UPDATE job_visits SET status = 'booked', replaces = NULL WHERE id = ?").bind(m.id));
      moved.ids.push(m.id);
    }
  }
  if (stmts.length) await d.batch(stmts);
  return moved;
}

/**
 * C14-20 and A2-26: book the set of visits (and any extra work) that waits
 * for the client. Used when the client approves it, and when the office
 * records that the client already agreed it in person or by phone. The
 * conditional update on visits_proposed_at makes two answers at once safe:
 * the second finds nothing to book. Sends the client's calendar invitations.
 * Returns null when the set changed or was already answered.
 */
export async function bookPendingSet(
  job: { id: string; name: string; status: string; visits_proposed_at: number | null },
  by: { id: string },
  client: { email: string; name: string | null },
  eventNote: (list: string) => string,
): Promise<{ list: string } | null> {
  const { formatDateLong } = await import("./availability");
  const d = await db();
  const t = now();
  if (!job.visits_proposed_at) return null;
  const { results: pending } = await d
    .prepare("SELECT id, start, replaces FROM job_visits WHERE job_id = ? AND status = 'proposed' ORDER BY start")
    .bind(job.id)
    .all<{ id: string; start: number; replaces: string | null }>();
  const visits = pending ?? [];
  const list = visits.map((v) => formatDateLong(v.start)).join(", ");
  const r = await d
    .prepare(
      "UPDATE jobs SET visits_proposed_at = NULL, visits_deadline = NULL, visits_note = NULL, visits_changes_note = NULL, visits_changes_at = NULL, updated_at = ? WHERE id = ? AND visits_proposed_at = ?",
    )
    .bind(t, job.id, job.visits_proposed_at)
    .run();
  if (!r.meta.changes) return null;
  // A2-24: moved visits take the place of the ones they replace.
  const moved = await applyMoves(job.id);
  await d.batch([
    d.prepare("UPDATE job_visits SET status = 'booked' WHERE job_id = ? AND status = 'proposed'").bind(job.id),
    d.prepare("UPDATE job_lines SET pending = 0 WHERE job_id = ? AND pending = 1").bind(job.id),
    d
      .prepare("INSERT INTO job_events (id, job_id, from_status, to_status, by_user_id, note) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(ulid(), job.id, job.status, job.status, by.id, eventNote(list)),
  ]);
  await inviteVisits(job.id, job.name, client, [...visits.filter((v) => !v.replaces).map((v) => v.id), ...moved.ids]);
  if (moved.first) {
    const { sendInvite } = await import("./email");
    const j = await d.prepare("SELECT confirmed_start, duration_min FROM jobs WHERE id = ?").bind(job.id).first<{ confirmed_start: number; duration_min: number | null }>();
    if (j?.confirmed_start)
      await sendInvite({
        to: client.email,
        attendees: [{ email: client.email, name: client.name ?? undefined }],
        subject: `New time — ${job.name}, ${formatDateLong(j.confirmed_start)}`,
        method: "REQUEST",
        uid: `job-${job.id}@solvohome.com`,
        sequence: Math.floor(t / 60),
        summary: `Solvo — ${job.name}`,
        description: `Reference: ${job.name}`,
        dtstart: new Date(j.confirmed_start * 1000),
        dtend: new Date((j.confirmed_start + (j.duration_min ?? 60) * 60) * 1000),
        template: "visit-confirmed",
        relatedId: job.id,
        text: `The first visit for ${job.name} has a new time.\n\n  When:     ${formatDateLong(j.confirmed_start)}\n\nThe calendar invitation is updated.\n\nSolvo Home Services`,
      });
  }
  return { list };
}

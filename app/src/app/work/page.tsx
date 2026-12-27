import Link from "next/link";
import { requireStaffPage } from "@/lib/authz";
import { db, now } from "@/lib/db";
import { formatDateLong, formatDay, lisbonDate, lisbonTime, lisbonToUnix } from "@/lib/availability";
import { nextDate } from "@/lib/blocked";
import StatusPill from "@/components/StatusPill";

export const dynamic = "force-dynamic";
export const metadata = { title: "Today" };

type Row = {
  id: string;
  name: string;
  status: string;
  start: number | null;
  duration_min: number | null;
  address_text: string | null;
  client_name: string | null;
};
type Task = { job_id: string; name: string; status: "open" | "done" | "not_done" };

/**
 * A1-07: a technician's Today — their own jobs for today in time order, each
 * with its tasks, then the rest of the week, then anything later or not yet
 * booked. Only jobs assigned to them (A9-01, B-08); office staff see the same
 * list for themselves.
 */
export default async function WorkPage() {
  const user = await requireStaffPage();
  const d = await db();
  const t = now();
  const today = lisbonDate(t);
  const dayStart = lisbonToUnix(today, "00:00");
  const dayEnd = lisbonToUnix(nextDate(today), "00:00");
  let weekEnd = dayEnd;
  for (let i = 0, dt = nextDate(today); i < 6; i++, dt = nextDate(dt)) weekEnd = lisbonToUnix(nextDate(dt), "00:00");

  const [jobsRes, visitsRes] = await Promise.all([
    d
      .prepare(
        `SELECT j.id, j.name, j.status, COALESCE(j.confirmed_start, j.proposed_start, j.requested_start) AS start,
                j.duration_min, p.address_text, u.name AS client_name
           FROM job_assignees a
           JOIN jobs j ON j.id = a.job_id
           JOIN users u ON u.id = j.user_id
           LEFT JOIN properties p ON p.id = j.property_id
          WHERE a.user_id = ? AND j.status IN ('Proposed','Confirmed','In progress','Under review')
          ORDER BY start`,
      )
      .bind(user.id)
      .all<Row>(),
    // A6-13: later visits of a job count on their own day.
    d
      .prepare(
        `SELECT v.job_id, v.start, v.duration_min FROM job_visits v JOIN job_assignees a ON a.job_id = v.job_id
          WHERE a.user_id = ? AND v.status = 'booked' AND v.start + v.duration_min * 60 > ?`,
      )
      .bind(user.id, t)
      .all<{ job_id: string; start: number; duration_min: number }>(),
  ]);
  const jobs = jobsRes.results ?? [];
  const visits = visitsRes.results ?? [];

  type Item = Row & { at: number | null; visit: boolean };
  const items: Item[] = [];
  for (const j of jobs) {
    items.push({ ...j, at: j.start, visit: false });
    for (const v of visits.filter((x) => x.job_id === j.id)) items.push({ ...j, at: v.start, duration_min: v.duration_min, visit: true });
  }
  const isToday = (i: Item) => i.status === "In progress" || (i.at !== null && i.at >= dayStart && i.at < dayEnd);
  const todays = items.filter(isToday).sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
  const todayIds = new Set(todays.map((i) => i.id));
  const week = items.filter((i) => !todayIds.has(i.id) && i.at !== null && i.at >= dayEnd && i.at < weekEnd && i.status !== "Under review").sort((a, b) => a.at! - b.at!);
  const shown = new Set([...todayIds, ...week.map((i) => i.id)]);
  const later = items.filter((i) => !i.visit && !shown.has(i.id)).sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity));

  const ids = [...todayIds];
  const tasks: Task[] = ids.length
    ? ((
        await d
          .prepare(`SELECT job_id, name, status FROM job_tasks WHERE job_id IN (${ids.map(() => "?").join(",")}) ORDER BY sort_order`)
          .bind(...ids)
          .all<Task>()
      ).results ?? [])
    : [];

  const when = (i: Item) =>
    i.at === null ? "Date to be agreed" : `${lisbonTime(i.at)}${i.duration_min ? `–${lisbonTime(i.at + i.duration_min * 60)}` : ""}`;

  return (
    <div className="stack">
      <div>
        <h1>Today</h1>
        <p className="muted">{formatDay(t)}</p>
      </div>

      <section className="stack" aria-labelledby="today-h">
        <h2 id="today-h">Your jobs today</h2>
        {!todays.length ? (
          <div className="card empty">
            <p>Nothing booked for you today.</p>
          </div>
        ) : (
          todays.map((i) => {
            const mine = tasks.filter((k) => k.job_id === i.id);
            const open = mine.filter((k) => k.status === "open").length;
            return (
              <Link key={`${i.id}-${i.at}`} href={`/work/${i.id}`} className="card stack today-job">
                <div className="section-head" style={{ marginBottom: 0 }}>
                  <strong className="mono">{i.name}</strong>
                  <StatusPill status={i.status} />
                </div>
                <div>
                  <strong>{when(i)}</strong>
                  {i.visit ? " · next visit" : ""}
                  {" · "}
                  {i.client_name ?? "Client"}
                </div>
                {i.address_text && <div className="muted">{i.address_text}</div>}
                {mine.length > 0 && (
                  <div>
                    <div className="muted" style={{ marginBottom: "0.25rem" }}>
                      Tasks: {open ? `${open} of ${mine.length} to do` : "all ticked off"}
                    </div>
                    <ul className="task-mini">
                      {mine.map((k, n) => (
                        <li key={n} className={k.status === "open" ? "" : "muted"}>
                          {k.status === "done" ? "✓ " : k.status === "not_done" ? "✕ " : "○ "}
                          {k.name}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </Link>
            );
          })
        )}
      </section>

      {week.length > 0 && (
        <section className="card stack" aria-labelledby="week-h">
          <h2 id="week-h">Rest of the week</h2>
          <ul className="plain-list">
            {week.map((i) => (
              <li key={`${i.id}-${i.at}`}>
                <Link href={`/work/${i.id}`}>
                  <span className="mono">{i.name}</span>
                </Link>{" "}
                · {formatDateLong(i.at!)}
                {i.visit ? " (next visit)" : ""}
                {i.address_text ? <span className="muted"> · {i.address_text}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      )}

      {later.length > 0 && (
        <section className="card stack" aria-labelledby="later-h">
          <h2 id="later-h">Later and waiting</h2>
          <ul className="plain-list">
            {later.map((i) => (
              <li key={i.id}>
                <Link href={`/work/${i.id}`}>
                  <span className="mono">{i.name}</span>
                </Link>{" "}
                · {i.status === "Under review" ? "Sent for review" : i.at ? formatDateLong(i.at) : "Date to be agreed"}{" "}
                <StatusPill status={i.status} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

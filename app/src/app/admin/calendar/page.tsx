import { ymdDayDate } from "@/lib/dates";
import { heldStartSql } from "@/lib/holds";
import { blockedBetween } from "@/lib/blocked";
import Link from "next/link";
import WeekGrid, { type GridDay } from "@/components/WeekGrid";
import { requireOfficePage } from "@/lib/authz";
import { lisbonDate, lisbonTime, lisbonToUnix, formatDateLong } from "@/lib/availability";
import { db, now } from "@/lib/db";
import { statusLabel } from "@/components/StatusPill";
import CalendarKey, { OFFICE_KEY } from "@/components/CalendarKey";

export const dynamic = "force-dynamic";
export const metadata = { title: "Calendar" };

type View = "week" | "day" | "list";

type Ev = {
  id: string;
  name: string;
  status: string;
  is_emergency: number;
  start: number;
  dur: number | null;
  response_deadline: number | null;
  client_name: string | null;
  address_text: string | null;
};

function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

function weekday(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function heading(date: string): string {
  return ymdDayDate(date, true);
}

/**
 * A5: the calendar, built entirely from job records (J-05, A5-04) — nothing
 * is stored separately. Confirmed jobs are solid, proposals are held but
 * tentative with their response deadline (A5-02), working hours are shown per
 * day. Week view by default; the week's columns stack into a list on a phone
 * (A5-01). Synced personal busy time (A5-02, A5-04) arrives with Google sync.
 */
export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; date?: string }>;
}) {
  await requireOfficePage();
  const { view: viewQ, date: dateQ } = await searchParams;
  const view: View = viewQ === "day" || viewQ === "list" ? viewQ : "week";
  const today = lisbonDate(now());
  const date = /^\d{4}-\d{2}-\d{2}$/.test(dateQ ?? "") ? dateQ! : today;

  const first = view === "week" ? addDays(date, -((weekday(date) + 6) % 7)) : date;
  // A5-01: the grid loads four weeks so the arrows can move a week (computer) or 3 days (phone) without a reload.
  const nDays = view === "week" ? 28 : view === "day" ? 1 : 30;
  const days = Array.from({ length: nDays }, (_, i) => addDays(first, i));
  const from = lisbonToUnix(first, "00:00");
  const to = lisbonToUnix(addDays(first, nDays), "00:00");

  const d = await db();
  const [evRes, rulesRes, blocksRes] = await Promise.all([
    d
      .prepare(
        `SELECT j.id, j.name, j.status, j.is_emergency, ${heldStartSql("j")} AS start,
                COALESCE(j.duration_min, j.client_estimate_min) AS dur, j.response_deadline, u.name AS client_name, p.address_text
           FROM jobs j JOIN users u ON u.id = j.user_id LEFT JOIN properties p ON p.id = j.property_id
          WHERE j.status IN ('Requested','Proposed','Confirmed','In progress','Under review','Completed','Paid')
            AND ${heldStartSql("j")} >= ?1 AND ${heldStartSql("j")} < ?2
         UNION ALL
         -- A6-13: a job's later visits, as their own events.
         -- A2-22, A2-23: a visit waiting for the client's answer shows as Proposed (dashed).
         SELECT j.id, j.name || ' (another visit)', CASE v.status WHEN 'proposed' THEN 'Proposed' ELSE j.status END,
                j.is_emergency, v.start, v.duration_min, NULL, u.name, p.address_text
           FROM job_visits v JOIN jobs j ON j.id = v.job_id JOIN users u ON u.id = j.user_id LEFT JOIN properties p ON p.id = j.property_id
          WHERE v.start >= ?1 AND v.start < ?2 AND j.status != 'Cancelled'
          ORDER BY start`,
      )
      .bind(from, to)
      .all<Ev>(),
    d.prepare("SELECT weekday, start_time, end_time FROM availability_rules WHERE active = 1 ORDER BY start_time").all<{ weekday: number; start_time: string; end_time: string }>(),
    // BR-16, A5-08, A5-09: own blocks (one or several days) and Google Calendar busy time.
    blockedBetween(from, to),
  ]);
  const events = evRes.results ?? [];
  const rules = rulesRes.results ?? [];
  const blocks = blocksRes;

  const step = view === "week" ? 7 : view === "day" ? 1 : 30;

  // A5-01: grid areas per day — working hours blue, own blocks and Google busy grey, jobs as labelled blocks.
  const mins = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number);
    return h * 60 + m;
  };
  const statusCls: Record<string, string> = {
    Requested: "st-requested",
    Proposed: "st-proposed",
    Confirmed: "st-confirmed",
    "In progress": "st-progress",
    "Under review": "st-review",
    Invoiced: "st-done",
    Completed: "st-done",
    Paid: "st-done",
  };
  let startHour = rules.length ? Math.floor(Math.min(...rules.map((r) => mins(r.start_time))) / 60) : 8;
  let endHour = rules.length ? Math.ceil(Math.max(...rules.map((r) => mins(r.end_time))) / 60) : 18;
  const gridDays: GridDay[] = days.map((dt) => {
    const d0 = lisbonToUnix(dt, "00:00");
    const d1 = lisbonToUnix(addDays(dt, 1), "00:00");
    const toMin = (u: number) => Math.round((Math.min(Math.max(u, d0), d1) - d0) / 60);
    const areas: GridDay["areas"] = [];
    const notes: string[] = [];
    const dayBlocks = blocks.filter((b) => b.start < d1 && b.end > d0);
    const wholeDay = (b: (typeof blocks)[number]) => b.allDay || (b.start <= d0 && b.end >= d1);
    // An all-day block of Steve's own closes the day; all-day Google items are only listed.
    const closed = dayBlocks.some((b) => wholeDay(b) && b.kind === "block");
    if (!closed) for (const r of rules.filter((r) => r.weekday === weekday(dt))) areas.push({ from: mins(r.start_time), to: mins(r.end_time), kind: "free" });
    for (const b of dayBlocks) {
      const what = `${b.kind === "google" ? "Busy (Google)" : "Blocked"}${b.label ? `: ${b.label}` : ""}`;
      if (wholeDay(b)) {
        notes.push(`All day · ${what}`);
        continue;
      }
      const from = toMin(b.start);
      const to = toMin(b.end);
      startHour = Math.min(startHour, Math.floor(from / 60));
      endHour = Math.max(endHour, Math.ceil(to / 60));
      areas.push({ from, to, kind: "busy", label: b.kind === "google" ? "Busy (Google)" : "Blocked", sub: b.label ?? undefined });
    }
    for (const e of events.filter((e) => lisbonDate(e.start) === dt)) {
      const from = toMin(e.start);
      const to = toMin(e.start + (e.dur ?? 60) * 60);
      startHour = Math.min(startHour, Math.floor(from / 60));
      endHour = Math.max(endHour, Math.ceil(to / 60));
      areas.push({
        from,
        to,
        kind: "job",
        label: `${lisbonTime(e.start)} ${e.name}`,
        sub: `${e.client_name ?? ""} · ${e.is_emergency ? "Emergency" : statusLabel(e.status)}`,
        href: lisbonDate(e.start) === today && ["Confirmed", "In progress"].includes(e.status) ? `/work/${e.id}` : `/admin/jobs/${e.id}`,
        cls: `${statusCls[e.status] ?? ""}${e.status === "Proposed" ? " cal-tentative" : ""}`,
      });
    }
    const [y, m, dd] = dt.split("-").map(Number);
    const dte = new Date(Date.UTC(y, m - 1, dd));
    return {
      date: dt,
      label: ymdDayDate(dt),
      short: ymdDayDate(dt),
      areas,
      notes,
    };
  });
  const href = (v: View, dt: string) => `/admin/calendar?view=${v}&date=${dt}`;

  const Event = ({ e }: { e: Ev }) => {
    const tentative = e.status === "Proposed";
    const end = e.start + (e.dur ?? 60) * 60;
    return (
      <Link
        href={lisbonDate(e.start) === today && ["Confirmed", "In progress"].includes(e.status) ? `/work/${e.id}` : `/admin/jobs/${e.id}`}
        className={`cal-ev ${tentative ? "cal-tentative" : ""} ${e.is_emergency ? "cal-emergency" : ""}`}>
        <span className="mono">
          {lisbonTime(e.start)}–{lisbonTime(end)}
        </span>{" "}
        <strong>{e.name}</strong>
        <span className="cal-meta">
          {e.client_name ?? ""}
          {e.address_text ? ` · ${e.address_text.split("\n")[0]}` : ""}
        </span>
        <span className="cal-meta">
          {tentative
            ? `Held, tentative${e.response_deadline ? ` · answer by ${formatDateLong(e.response_deadline)}` : ""}`
            : e.is_emergency
              ? "Emergency"
              : e.status}
        </span>
      </Link>
    );
  };

  return (
    <div className="stack">
      <div className="section-head">
        <h1>Calendar</h1>
        <div className="btn-row">
          {(["week", "day", "list"] as View[]).map((v) => (
            <Link key={v} className={`btn ${v === view ? "btn-primary" : "btn-secondary"}`} href={href(v, date)} aria-current={v === view ? "page" : undefined}>
              {v[0].toUpperCase() + v.slice(1)}
            </Link>
          ))}
        </div>
      </div>
      <div className="btn-row">
        <Link className="btn btn-secondary" href={href(view, addDays(first, -step))}>← Earlier</Link>
        <Link className="btn btn-secondary" href={href(view, today)}>Today</Link>
        <Link className="btn btn-secondary" href={href(view, addDays(first, step))}>Later →</Link>
        <Link className="btn btn-secondary" href="/admin/calendar/hours">Working hours and days off</Link>
      </div>
      <CalendarKey items={OFFICE_KEY} />
      <p className="muted">Tap a job to open it.</p>

      {view === "list" ? (
        !events.length ? (
          <div className="card empty"><p>Nothing booked or proposed in the next 30 days.</p></div>
        ) : (
          <div className="card stack">
            {days
              .filter((dt) => events.some((e) => lisbonDate(e.start) === dt))
              .map((dt) => (
                <section key={dt}>
                  <h2 style={{ fontSize: "1rem" }}>{heading(dt)}</h2>
                  <div className="stack">
                    {events.filter((e) => lisbonDate(e.start) === dt).map((e) => <Event key={e.id} e={e} />)}
                  </div>
                </section>
              ))}
          </div>
        )
      ) : (
        <WeekGrid days={gridDays} startHour={Math.max(6, startHour)} endHour={Math.min(22, Math.max(endHour, startHour + 1))} />
      )}
    </div>
  );
}

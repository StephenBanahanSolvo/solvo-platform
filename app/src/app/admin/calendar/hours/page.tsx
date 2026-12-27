import { ymdDayDate } from "@/lib/dates";
import Link from "next/link";
import { requireOfficePage } from "@/lib/authz";
import { formatDateLong } from "@/lib/availability";
import { db, env } from "@/lib/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "Working hours" };

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/**
 * A9-02 working hours and days off, which BR-16 availability is derived
 * from: what clients may pick (C17-02) is these hours, minus days off, minus
 * jobs holding time. One window per day here; split days can be added later.
 */
export default async function HoursPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireOfficePage();
  const { ok, error } = await searchParams;
  const d = await db();
  const [rules, blocks, sync, upcoming] = await Promise.all([
    d.prepare("SELECT weekday, start_time, end_time, active FROM availability_rules ORDER BY weekday, start_time").all<{ weekday: number; start_time: string; end_time: string; active: number }>(),
    d
      .prepare("SELECT id, date, end_date, start_time, end_time, reason FROM availability_blocks WHERE COALESCE(end_date, date) >= date('now') ORDER BY date")
      .all<{ id: string; date: string; end_date: string | null; start_time: string | null; end_time: string | null; reason: string | null }>(),
    d.prepare("SELECT last_attempt_at, last_ok_at, last_error, busy_count FROM calendar_sync WHERE source = 'google'").first<{ last_attempt_at: number | null; last_ok_at: number | null; last_error: string | null; busy_count: number }>(),
    d.prepare("SELECT COUNT(*) n FROM calendar_busy WHERE source = 'google' AND end > unixepoch() AND start < unixepoch() + 30 * 86400").first<{ n: number }>(),
  ]);
  const { GOOGLE_CALENDAR_ICS_URL: gUrl } = (await env()) as unknown as { GOOGLE_CALENDAR_ICS_URL?: string };
  const day = (dt: string) => ymdDayDate(dt);
  const span = (b: { date: string; end_date: string | null; start_time: string | null; end_time: string | null }) => {
    const multi = b.end_date && b.end_date !== b.date;
    if (!multi) return `${day(b.date)}, ${b.start_time ? `${b.start_time}–${b.end_time ?? "end of day"}` : "all day"}`;
    return `${day(b.date)}${b.start_time ? ` ${b.start_time}` : ""} to ${day(b.end_date!)}${b.end_time ? ` ${b.end_time}` : " (end of day)"}`;
  };
  const rule = (wd: number) => (rules.results ?? []).find((r) => r.weekday === wd);
  const order = [1, 2, 3, 4, 5, 6, 0];

  return (
    <div className="stack">
      <Link className="backlink" href="/admin/calendar"><span aria-hidden="true">&larr;</span> Back to the calendar</Link>
      <h1>Working hours and days off</h1>
      <p className="muted">Clients can only pick start times inside these hours. Jobs already booked are not moved by a change here.</p>
      {ok && <div className="msg msg-ok" role="status">{ok}</div>}
      {error && <div className="msg msg-error" role="alert">{error}</div>}

      <form method="post" action="/api/admin/availability" className="card">
        <input type="hidden" name="action" value="week" />
        <h2>Each week</h2>
        {order.map((wd) => {
          const r = rule(wd);
          return (
            <div key={wd} className="inline-fields" style={{ marginBottom: "0.75rem" }}>
              <label className="checkbox" style={{ marginBottom: 0, width: "9rem" }}>
                <input type="checkbox" name={`on_${wd}`} value="1" defaultChecked={!!r?.active} />
                <span>{DAYS[wd]}</span>
              </label>
              <div className="field">
                <label htmlFor={`from_${wd}`} className="sr-only">{DAYS[wd]} from</label>
                <input id={`from_${wd}`} name={`from_${wd}`} type="time" step={900} defaultValue={r?.start_time ?? "09:00"} />
              </div>
              <span aria-hidden="true">to</span>
              <div className="field">
                <label htmlFor={`to_${wd}`} className="sr-only">{DAYS[wd]} until</label>
                <input id={`to_${wd}`} name={`to_${wd}`} type="time" step={900} defaultValue={r?.end_time ?? "18:00"} />
              </div>
            </div>
          );
        })}
        <button className="btn btn-primary" type="submit">Save weekly hours</button>
      </form>

      <section className="card stack" id="google">
        <h2>Google Calendar</h2>
        <p className="muted">
          Anything in your Google Calendar blocks that time for clients and shows as busy on your calendar (A5-08). Clients never see
          what it is. Read every 15 minutes.
        </p>
        {!gUrl ? (
          <div className="msg msg-info">
            Not connected yet. In Google Calendar on a computer: Settings → your calendar → <strong>Integrate calendar</strong> → copy the{" "}
            <strong>Secret address in iCal format</strong>. Save it in Cloudflare as a secret named <code>GOOGLE_CALENDAR_ICS_URL</code> on the
            Worker &quot;solvo&quot;, then press Sync now.
          </div>
        ) : sync?.last_error ? (
          <div className="msg msg-error" role="alert">
            Last try failed{sync.last_attempt_at ? ` (${formatDateLong(sync.last_attempt_at)})` : ""}: {sync.last_error}.
            {sync.last_ok_at ? ` Busy times from the last good read (${formatDateLong(sync.last_ok_at)}) still apply.` : ""}
          </div>
        ) : sync?.last_ok_at ? (
          <p>
            Connected. Last read {formatDateLong(sync.last_ok_at)}: {upcoming?.n ?? 0} busy time{upcoming?.n === 1 ? "" : "s"} in the next 30 days.
          </p>
        ) : (
          <p>Connected, not read yet.</p>
        )}
        {gUrl && (
          <form method="post" action="/api/admin/availability">
            <input type="hidden" name="action" value="sync" />
            <button className="btn btn-secondary" type="submit">Sync now</button>
          </form>
        )}
      </section>

      <section className="card stack">
        <h2>Days off and blocked times</h2>
        <p className="muted">One day or several. Leave the times blank to block whole days (A5-09).</p>
        {!(blocks.results ?? []).length ? (
          <p className="muted">None coming up.</p>
        ) : (
          <ul>
            {(blocks.results ?? []).map((b) => (
              <li key={b.id}>
                {span(b)}
                {b.reason ? ` — ${b.reason}` : ""}
                <form method="post" action="/api/admin/availability" style={{ display: "inline", marginLeft: 8 }}>
                  <input type="hidden" name="action" value="unblock" />
                  <input type="hidden" name="id" value={b.id} />
                  <button className="btn btn-secondary" type="submit">Remove</button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <form method="post" action="/api/admin/availability" className="inline-fields">
          <input type="hidden" name="action" value="block" />
          <div className="field">
            <label htmlFor="b-date">From day</label>
            <input id="b-date" name="date" type="date" required />
          </div>
          <div className="field">
            <label htmlFor="b-from">From time (blank = start of day)</label>
            <input id="b-from" name="from" type="time" step={900} />
          </div>
          <div className="field">
            <label htmlFor="b-end">Until day (blank = same day)</label>
            <input id="b-end" name="end_date" type="date" />
          </div>
          <div className="field">
            <label htmlFor="b-to">Until time (blank = end of day)</label>
            <input id="b-to" name="to" type="time" step={900} />
          </div>
          <div className="field" style={{ flex: "1 1 12rem" }}>
            <label htmlFor="b-reason">Reason (only you see it)</label>
            <input id="b-reason" name="reason" type="text" />
          </div>
          <button className="btn btn-secondary" type="submit">Block it</button>
        </form>
      </section>
    </div>
  );
}

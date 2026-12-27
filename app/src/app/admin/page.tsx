import { dayDate } from "@/lib/dates";
import Link from "next/link";
import StatusPill from "@/components/StatusPill";
import { requireOfficePage } from "@/lib/authz";
import { formatDateLong, lisbonDate, lisbonTime, lisbonToUnix } from "@/lib/availability";
import { blockedBetween } from "@/lib/blocked";
import { db, now } from "@/lib/db";
import { readWatch } from "@/lib/watch";

export const dynamic = "force-dynamic";
export const metadata = { title: "Overview" };

type Slot = {
  id: string;
  name: string;
  status: string;
  is_emergency: number;
  start: number;
  duration_min: number | null;
  client_name: string | null;
  address_text: string | null;
  extra: number;
};

type Action = { kind: "job" | "enquiry"; id: string; name: string; what: string; at: number; is_member: number; is_emergency: number; anchor: string };

const dayLabel = (u: number) =>
  dayDate(u, true);

/**
 * A1 Overview: the office start page. Every card and list is derived from
 * current state (Critical Rule 8); nothing here is a queue someone maintains.
 * A1-01 cards, A1-02 today's and tomorrow's schedule, A1-03 every task that
 * waits on Steve, A1-04 open emergencies. The low-stock card arrives with
 * stock control (Phase 2).
 */
export default async function AdminHome({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  await requireOfficePage();
  const { ok, error } = await searchParams;
  const d = await db();
  const nowU = now();
  const today = lisbonDate(nowU);
  const dayStart = lisbonToUnix(today, "00:00");
  const tomorrowStart = lisbonToUnix(lisbonDate(dayStart + 36 * 3600), "00:00");
  const tomorrowEnd = lisbonToUnix(lisbonDate(tomorrowStart + 36 * 3600), "00:00");

  const [slotRes, blocks, counts, emergRes, jobActRes, enqRes] = await Promise.all([
    d
      .prepare(
        `SELECT j.id, j.name, j.status, j.is_emergency, j.confirmed_start AS start, j.duration_min,
                u.name AS client_name, p.address_text, 0 AS extra
           FROM jobs j JOIN users u ON u.id = j.user_id LEFT JOIN properties p ON p.id = j.property_id
          WHERE j.confirmed_start >= ?1 AND j.confirmed_start < ?2
            AND j.status IN ('Proposed','Confirmed','In progress','Under review','Completed','Paid')
         UNION ALL
         SELECT j.id, j.name, CASE WHEN v.status = 'proposed' THEN 'Proposed' ELSE j.status END, j.is_emergency, v.start, v.duration_min,
                u.name, p.address_text, 1
           FROM job_visits v JOIN jobs j ON j.id = v.job_id JOIN users u ON u.id = j.user_id LEFT JOIN properties p ON p.id = j.property_id
          WHERE v.start >= ?1 AND v.start < ?2 AND j.status IN ('Proposed','Confirmed','In progress')
          ORDER BY start`,
      )
      .bind(dayStart, tomorrowEnd)
      .all<Slot>(),
    blockedBetween(dayStart, tomorrowEnd),
    d
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM jobs WHERE status = 'Requested' OR (status = 'Proposed' AND changes_requested_at IS NOT NULL)) AS requests,
           (SELECT COUNT(*) FROM jobs WHERE status = 'Under review') AS review,
           (SELECT COUNT(*) FROM jobs WHERE status = 'Completed') AS unpaid`,
      )
      .first<{ requests: number; review: number; unpaid: number }>(),
    d
      .prepare(
        `SELECT 'job' AS kind, j.id, j.name AS title, j.status AS detail, j.updated_at AS at
           FROM jobs j WHERE j.is_emergency = 1 AND j.status IN ('Requested','Confirmed','In progress')
         UNION ALL
         SELECT 'enquiry', e.id, e.name, 'Emergency enquiry', e.created_at
           FROM enquiries e WHERE e.urgency = 'emergency' AND e.status = 'new' AND e.spam_reason IS NULL
         UNION ALL
         SELECT 'tap', u.id, COALESCE(u.name, u.email), 'Tapped ' || CASE c.channel WHEN 'call' THEN 'Call' ELSE 'WhatsApp' END || ' on the emergency screen', c.created_at
           FROM emergency_contacts c JOIN users u ON u.id = c.user_id WHERE c.handled_at IS NULL
         ORDER BY at DESC`,
      )
      .all<{ kind: string; id: string; title: string; detail: string; at: number }>(),
    // A1-03: every task that waits on Steve. Nothing that waits on the client,
    // and nothing cancelled.
    d
      .prepare(
        `WITH last_msg AS (
           SELECT m.job_id, m.author_id, m.kind, m.created_at,
                  ROW_NUMBER() OVER (PARTITION BY m.job_id ORDER BY m.created_at DESC) AS rn
             FROM job_messages m WHERE m.kind <> 'system' AND m.visibility = 'client'
         )
         SELECT j.id, j.name, u.is_member, j.is_emergency,
                CASE
                  WHEN j.status = 'Requested' THEN 'New request: send a proposal'
                  WHEN j.status = 'Proposed' AND j.changes_requested_at IS NOT NULL THEN 'The client asked for changes to the proposal'
                  WHEN j.visits_changes_at IS NOT NULL AND j.visits_proposed_at IS NOT NULL THEN 'The client asked for changes to the extra visits'
                  WHEN j.status = 'Under review' THEN 'Work done: check the report and send the invoice'
                  WHEN j.status = 'Paid' THEN 'Paid: add the receipt'
                  WHEN lm.kind = 'reschedule_request' THEN 'The client asked for a new time'
                  ELSE 'The client sent a message'
                END AS what,
                CASE
                  WHEN j.status = 'Requested' THEN j.created_at
                  WHEN j.status = 'Proposed' AND j.changes_requested_at IS NOT NULL THEN j.changes_requested_at
                  WHEN j.visits_changes_at IS NOT NULL AND j.visits_proposed_at IS NOT NULL THEN j.visits_changes_at
                  WHEN j.status IN ('Under review','Paid') THEN j.updated_at
                  ELSE lm.created_at
                END AS at,
                CASE
                  WHEN j.visits_changes_at IS NOT NULL AND j.visits_proposed_at IS NOT NULL THEN '#visits'
                  WHEN j.status IN ('Requested','Proposed','Under review','Paid') THEN ''
                  ELSE '#messages'
                END AS anchor
           FROM jobs j JOIN users u ON u.id = j.user_id
           LEFT JOIN last_msg lm ON lm.job_id = j.id AND lm.rn = 1
          WHERE j.status = 'Requested'
             OR (j.status = 'Proposed' AND j.changes_requested_at IS NOT NULL)
             OR (j.visits_changes_at IS NOT NULL AND j.visits_proposed_at IS NOT NULL)
             OR j.status = 'Under review'
             OR (j.status = 'Paid' AND j.receipt_media_id IS NULL AND COALESCE(j.paid_method, '') <> 'Nothing to pay')
             OR (j.status NOT IN ('Cancelled','Draft') AND lm.author_id = j.user_id
                 -- A new-time request is answered by a new proposal or by new visit times (A2-24).
                 AND (lm.kind <> 'reschedule_request'
                      OR (lm.created_at > COALESCE(j.proposed_at, 0)
                          AND NOT EXISTS (SELECT 1 FROM job_messages s WHERE s.job_id = j.id AND s.kind = 'system' AND s.created_at >= lm.created_at))))
          LIMIT 50`,
      )
      .all<{ id: string; name: string; is_member: number; is_emergency: number; what: string; at: number; anchor: string }>(),
    d
      .prepare(
        `SELECT e.id, e.name, e.created_at AS at, e.urgency
           FROM enquiries e WHERE e.status = 'new' AND e.spam_reason IS NULL ORDER BY e.created_at LIMIT 30`,
      )
      .all<{ id: string; name: string; at: number; urgency: string | null }>(),
  ]);

  const watch = await readWatch(d, nowU);
  const slots = slotRes.results ?? [];
  const c = counts ?? { requests: 0, review: 0, unpaid: 0 };
  const emerg = emergRes.results ?? [];
  const actions: Action[] = [
    ...(jobActRes.results ?? []).map((a) => ({ ...a, kind: "job" as const })),
    ...(enqRes.results ?? []).map((e) => ({
      kind: "enquiry" as const,
      id: e.id,
      name: e.name,
      what: "New enquiry: reply to it",
      at: e.at,
      is_member: 0,
      is_emergency: e.urgency === "emergency" ? 1 : 0,
      anchor: "",
    })),
  ].sort((a, b) => b.is_emergency - a.is_emergency || b.is_member - a.is_member || a.at - b.at);

  const days = [
    { key: "today", title: "Today", start: dayStart, end: tomorrowStart },
    { key: "tomorrow", title: "Tomorrow", start: tomorrowStart, end: tomorrowEnd },
  ].map((day) => {
    const jobs = slots.filter((s) => s.start >= day.start && s.start < day.end);
    const own = blocks.filter((b) => b.start < day.end && b.end > day.start);
    const rows = [
      ...jobs.map((j) => ({ at: j.start, job: j, block: null as (typeof own)[number] | null })),
      ...own.map((b) => ({ at: Math.max(b.start, day.start), job: null as Slot | null, block: b })),
    ].sort((a, b) => a.at - b.at);
    return { ...day, jobs, rows };
  });
  const count = (key: string) => days.find((x) => x.key === key)!.jobs.filter((j) => j.status !== "Proposed").length;

  const cards = [
    { label: "Today's jobs", n: count("today"), href: "#today" },
    { label: "Tomorrow's jobs", n: count("tomorrow"), href: "#tomorrow" },
    { label: "Requests waiting", n: c.requests, href: "/admin/requests" },
    { label: "To review", n: c.review, href: "/admin/requests?tab=review" },
    { label: "Awaiting payment", n: c.unpaid, href: "/admin/jobs?status=Completed" },
    { label: "Open emergencies", n: emerg.length, href: emerg.length ? "#emerg" : "/admin/jobs", urgent: emerg.length > 0 },
  ];

  const mapLink = (addr: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr.replace(/\n/g, ", "))}`;

  return (
    <div className="stack">
      <h1>Overview</h1>
      {ok && <div className="msg msg-ok" role="status">{ok}</div>}
      {error && <div className="msg msg-error" role="alert">{error}</div>}

      {(watch.signupBurst || watch.emailFailing) && (
        <section className="card" style={{ borderColor: "var(--urgent)" }} aria-labelledby="watch-h">
          <h2 id="watch-h" style={{ color: "var(--urgent)" }}>Check this</h2>
          <ul>
            {watch.signupBurst && (
              <li>
                {watch.signupsHour} new accounts in the last hour ({watch.signupsDay} in 24 hours). That is more than usual and may be a bot.{" "}
                <Link href="/admin/users?role=clients">See the newest accounts</Link>
              </li>
            )}
            {watch.emailFailing && (
              <li>
                {watch.failedDay} emails failed to send in the last 24 hours
                {watch.quotaFailedDay > 0 ? `, ${watch.quotaFailedDay} of them because the daily sending limit was reached` : ""}. Clients may not have had their proposals or reminders.
              </li>
            )}
          </ul>
        </section>
      )}

      {emerg.length > 0 && (
        <section className="card" style={{ borderColor: "var(--urgent)" }} aria-labelledby="emerg">
          <h2 id="emerg" style={{ color: "var(--urgent)" }}>
            <span aria-hidden="true">▲</span> Emergencies
          </h2>
          <ul>
            {emerg.map((e) => (
              <li key={e.kind + e.id}>
                <Link href={e.kind === "job" ? `/admin/jobs/${e.id}` : e.kind === "tap" ? `/admin/users/${e.id}` : `/admin/enquiries/${e.id}`}>{e.title}</Link>{" "}
                <span className="muted">· {e.detail} · {formatDateLong(e.at)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="tiles">
        {cards.map((t) => (
          <Link key={t.label} href={t.href} className={`tile ${t.urgent ? "tile-urgent" : ""}`}>
            <span className="tile-n">{t.n}</span>
            <span className="tile-label">{t.label}</span>
          </Link>
        ))}
      </div>

      {days.map((day) => (
        <section key={day.key} aria-labelledby={day.key}>
          <h2 id={day.key}>
            {day.title} <span className="muted" style={{ fontWeight: 400 }}>· {dayLabel(day.start)}</span>
          </h2>
          {!day.rows.length ? (
            <div className="card empty"><p>Nothing in the calendar.</p></div>
          ) : (
            <div className="card">
              <ul className="schedule">
                {day.rows.map((r, i) =>
                  r.job ? (
                    <li key={r.job.id + r.at}>
                      <span className="schedule-time mono">
                        {lisbonTime(r.job.start)}
                        {r.job.duration_min ? `–${lisbonTime(r.job.start + r.job.duration_min * 60)}` : ""}
                      </span>
                      <span className="schedule-body">
                        <Link className="mono" href={`/admin/jobs/${r.job.id}`}>{r.job.name}</Link>
                        {r.job.extra ? <span className="muted"> · another visit</span> : null}{" "}
                        <StatusPill status={r.job.status} />
                        <span className="schedule-who">{r.job.client_name ?? "—"}</span>
                        {r.job.address_text ? (
                          <a className="schedule-where" href={mapLink(r.job.address_text)} target="_blank" rel="noopener noreferrer">
                            {r.job.address_text.split("\n").join(", ")} <span aria-hidden="true">↗</span>
                            <span className="visually-hidden"> (opens a map in a new tab)</span>
                          </a>
                        ) : (
                          <span className="muted">No address given</span>
                        )}
                      </span>
                    </li>
                  ) : (
                    <li key={"b" + i} className="schedule-blocked">
                      <span className="schedule-time mono">
                        {r.block!.allDay || (r.block!.start <= day.start && r.block!.end >= day.end)
                          ? "All day"
                          : `${lisbonTime(Math.max(r.block!.start, day.start))}–${lisbonTime(Math.min(r.block!.end, day.end))}`}
                      </span>
                      <span className="schedule-body">
                        <span>{r.block!.kind === "google" ? "Busy (Google)" : "Blocked time"}</span>
                        {r.block!.label ? <span className="muted"> · {r.block!.label}</span> : null}
                      </span>
                    </li>
                  ),
                )}
              </ul>
            </div>
          )}
        </section>
      ))}

      <section aria-labelledby="actions-h">
        <h2 id="actions-h">Needs your action ({actions.length})</h2>
        {!actions.length ? (
          <div className="card empty"><p>Nothing waiting on you.</p></div>
        ) : (
          <div className="card">
            <ul className="action-list">
              {actions.map((a) => (
                <li key={a.kind + a.id}>
                  <Link className="action-what" href={a.kind === "job" ? `/admin/jobs/${a.id}${a.anchor}` : `/admin/enquiries/${a.id}`}>
                    {a.what}
                  </Link>
                  <span className="action-meta">
                    <span className={a.kind === "job" ? "mono" : undefined}>{a.name}</span>
                    {a.is_emergency ? (
                      <span className="pill pill-cancelled"><span aria-hidden="true">▲</span>Emergency</span>
                    ) : a.is_member ? (
                      <span className="pill pill-confirmed"><span aria-hidden="true">✓</span>Solvo Plus</span>
                    ) : null}
                    <span className="muted">since {formatDateLong(a.at)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}

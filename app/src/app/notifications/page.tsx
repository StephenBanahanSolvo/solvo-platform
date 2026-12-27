import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { formatDateLong, lisbonDate, lisbonToUnix } from "@/lib/availability";
import { db, now } from "@/lib/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "Notifications" };

type N = { id: string; title: string; body: string | null; link: string | null; urgent: number; read_at: number | null; created_at: number; job_id: string | null; job_name: string | null };
type Entry = { key: string; jobId: string | null; jobName: string | null; items: N[]; unread: number; latest: N };

/**
 * C3-06 / A1: everything we have told you, newest first.
 * B-24: unread first, then today's read ones; older read ones under a collapsed "Earlier".
 * B-25: notifications about the same job are one entry; opening the job marks them read.
 */
export default async function NotificationsPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const d = await db();
  const { results } = await d
    .prepare(
      `SELECT n.id, n.title, n.body, n.link, n.urgent, n.read_at, n.created_at, n.job_id, j.name AS job_name
         FROM notifications n LEFT JOIN jobs j ON j.id = n.job_id
        WHERE n.user_id = ? ORDER BY n.created_at DESC LIMIT 200`,
    )
    .bind(user.id)
    .all<N>();
  const all = results ?? [];
  const entries: Entry[] = [];
  const byJob = new Map<string, Entry>();
  for (const n of all) {
    const g = n.job_id ? byJob.get(n.job_id) : undefined;
    if (g) {
      g.items.push(n);
      if (!n.read_at) g.unread++;
      continue;
    }
    const e: Entry = { key: n.job_id ?? n.id, jobId: n.job_id, jobName: n.job_name, items: [n], unread: n.read_at ? 0 : 1, latest: n };
    entries.push(e);
    if (n.job_id) byJob.set(n.job_id, e);
  }
  // B-24: unread first, then today's read ones; read ones from before today go under "Earlier".
  const todayStart = lisbonToUnix(lisbonDate(now()), "00:00");
  const isRecent = (e: Entry) => e.unread > 0 || e.latest.created_at >= todayStart;
  const fresh = [...entries.filter((e) => e.unread > 0), ...entries.filter((e) => e.unread === 0 && e.latest.created_at >= todayStart)];
  const earlier = entries.filter((e) => !isRecent(e));
  const unread = fresh.reduce((s, e) => s + e.unread, 0);

  return (
    <div className="stack">
      <div className="section-head">
        <h1>Notifications</h1>
        {unread > 0 && (
          <form method="post" action="/api/notifications">
            <button className="btn btn-secondary" type="submit">Mark all as read</button>
          </form>
        )}
      </div>
      {!all.length ? (
        <div className="card empty"><p>Nothing yet. Proposals, confirmations and reports appear here, and by email.</p></div>
      ) : (
        <>
          {fresh.length ? (
            <ul className="stack" style={{ listStyle: "none", padding: 0 }} aria-label="New">
              {fresh.map((e) => <EntryCard key={e.key} e={e} />)}
            </ul>
          ) : (
            <div className="card empty"><p>You are up to date.</p></div>
          )}
          {earlier.length > 0 && (
            <details className="card" id="earlier">
              <summary><strong>Earlier</strong> <span className="muted">({earlier.length})</span></summary>
              <ul className="stack" style={{ listStyle: "none", padding: 0, marginTop: "1rem" }}>
                {earlier.map((e) => <EntryCard key={e.key} e={e} />)}
              </ul>
            </details>
          )}
        </>
      )}
    </div>
  );
}

function Item({ n }: { n: N }) {
  return (
    <>
      <p style={{ marginBottom: "0.25rem" }}>
        {!n.read_at && <span className="pill pill-requested" style={{ marginRight: 6 }}>New</span>}
        <strong>{n.link ? <Link href={n.link}>{n.title}</Link> : n.title}</strong>
      </p>
      <p className="muted" style={{ marginBottom: "0.25rem" }}>{formatDateLong(n.created_at)}</p>
      {n.body && <p style={{ whiteSpace: "pre-wrap", marginBottom: 0 }}>{n.body}</p>}
    </>
  );
}

function EntryCard({ e }: { e: Entry }) {
  const style = e.unread ? (e.items.some((n) => !n.read_at && n.urgent) ? { borderColor: "var(--urgent)" } : { borderColor: "var(--ink)" }) : { opacity: 0.75 };
  if (e.items.length === 1)
    return (
      <li className="card" style={style}>
        <Item n={e.latest} />
      </li>
    );
  const link = e.items.find((n) => n.link)?.link ?? null;
  return (
    <li className="card" style={style}>
      <p style={{ marginBottom: "0.25rem" }}>
        {e.unread > 0 && <span className="pill pill-requested" style={{ marginRight: 6 }}>{e.unread} new</span>}
        <strong>
          {e.items.length} updates on {link ? <Link href={link}>{e.jobName ?? "a job"}</Link> : (e.jobName ?? "a job")}
        </strong>
      </p>
      <p className="muted" style={{ marginBottom: "0.5rem" }}>
        Latest: {e.latest.title} · {formatDateLong(e.latest.created_at)}
      </p>
      <details>
        <summary>Show all {e.items.length}</summary>
        <ul className="stack" style={{ listStyle: "none", padding: 0, marginTop: "0.75rem" }}>
          {e.items.map((n) => (
            <li key={n.id} style={{ borderTop: "1px solid var(--border)", paddingTop: "0.5rem" }}>
              <Item n={n} />
            </li>
          ))}
        </ul>
      </details>
      {e.unread > 0 && e.jobId && (
        <form method="post" action="/api/notifications" style={{ marginTop: "0.75rem" }}>
          <input type="hidden" name="job_id" value={e.jobId} />
          <button className="btn btn-secondary" type="submit">Mark these as read</button>
        </form>
      )}
    </li>
  );
}

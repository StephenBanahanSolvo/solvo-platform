import Link from "next/link";
import StatusPill from "@/components/StatusPill";
import { requireOfficePage } from "@/lib/authz";
import { formatDateLong } from "@/lib/availability";
import { db } from "@/lib/db";
import { STATUSES } from "@/lib/jobs";
import { statusLabel } from "@/components/StatusPill";

export const dynamic = "force-dynamic";
export const metadata = { title: "Jobs" };

/** Every job, filterable by status. Drafts are hidden unless asked for (A4-04). */
export default async function AdminJobsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string }>;
}) {
  await requireOfficePage();
  const { status, q } = await searchParams;
  const d = await db();
  const where: string[] = [];
  const binds: (string | number)[] = [];
  if (status && (STATUSES as readonly string[]).includes(status)) {
    where.push("j.status = ?");
    binds.push(status);
  } else {
    // Clients' own unfinished drafts are theirs; drafts the office created (or
    // converted from an enquiry) are office work and are listed.
    where.push("(j.status != 'Draft' OR j.created_by != j.user_id)");
  }
  if (q) {
    where.push("(j.name LIKE ?1x OR u.name LIKE ?1x OR u.email LIKE ?1x)".replaceAll("?1x", "?"));
    binds.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  // A2-25: Upcoming (next visit soonest first, undated requests last) and
  // Complete (most recently finished first). Cancelled jobs are counted and
  // reached through the status filter.
  const nowU = Math.floor(Date.now() / 1000);
  const { results } = await d
    .prepare(
      `SELECT j.id, j.name, j.status, j.is_emergency, u.name AS client_name, u.email,
              CASE WHEN COALESCE(j.confirmed_start, j.proposed_start, j.requested_start) < ?
                   THEN COALESCE((SELECT MIN(v.start) FROM job_visits v WHERE v.job_id = j.id AND v.status = 'booked' AND v.start >= ?),
                                 COALESCE(j.confirmed_start, j.proposed_start, j.requested_start))
                   ELSE COALESCE(j.confirmed_start, j.proposed_start, j.requested_start) END AS start,
              COALESCE(j.released_at, j.updated_at) AS done_at
         FROM jobs j JOIN users u ON u.id = j.user_id
        WHERE ${where.join(" AND ")}
        LIMIT 500`,
    )
    .bind(nowU, nowU, ...binds)
    .all<{ id: string; name: string; status: string; is_emergency: number; client_name: string | null; email: string; start: number | null; done_at: number }>();
  const all = results ?? [];
  const DONE = ["Under review", "Completed", "Paid"];
  const upcoming = all
    .filter((j) => !DONE.includes(j.status) && j.status !== "Cancelled")
    .sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity));
  const complete = all.filter((j) => DONE.includes(j.status)).sort((a, b) => b.done_at - a.done_at);
  const cancelled = all.filter((j) => j.status === "Cancelled");
  const showAll = !status;

  return (
    <div className="stack">
      <div className="section-head">
        <h1>Jobs</h1>
        <Link className="btn btn-primary" href="/admin/jobs/new">+ Create job</Link>
      </div>
      <form method="get" className="inline-fields card">
        <div className="field">
          <label htmlFor="status">Status</label>
          <select id="status" name="status" defaultValue={status ?? ""}>
            <option value="">All (except clients' unfinished drafts)</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>{statusLabel(s)}</option>
            ))}
          </select>
        </div>
        <div className="field" style={{ flex: "1 1 14rem" }}>
          <label htmlFor="q">Search</label>
          <input id="q" name="q" type="text" defaultValue={q ?? ""} placeholder="Job, client name or email" />
        </div>
        <button className="btn btn-secondary" type="submit">Show</button>
      </form>
      {!all.length ? (
        <div className="card empty"><p>No jobs match.</p></div>
      ) : (
        <>
          {(showAll || upcoming.length > 0) && (
            <section className="card" aria-labelledby="upcoming-h">
              <h2 id="upcoming-h">Upcoming ({upcoming.length})</h2>
              {upcoming.length ? <JobTable jobs={upcoming} when="start" /> : <p className="muted">Nothing upcoming.</p>}
            </section>
          )}
          {(showAll || complete.length > 0) && (
            <section className="card" aria-labelledby="complete-h">
              <h2 id="complete-h">Complete ({complete.length})</h2>
              {complete.length ? <JobTable jobs={complete} when="done" /> : <p className="muted">Nothing complete yet.</p>}
            </section>
          )}
          {status === "Cancelled" ? (
            <section className="card" aria-labelledby="cancelled-h">
              <h2 id="cancelled-h">Cancelled ({cancelled.length})</h2>
              <JobTable jobs={cancelled.sort((a, b) => b.done_at - a.done_at)} when="done" />
            </section>
          ) : cancelled.length > 0 ? (
            <p className="muted">
              <Link href="/admin/jobs?status=Cancelled">Show cancelled jobs ({cancelled.length})</Link>
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}

type Row = { id: string; name: string; status: string; is_emergency: number; client_name: string | null; email: string; start: number | null; done_at: number };

function JobTable({ jobs, when }: { jobs: Row[]; when: "start" | "done" }) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">Job</th>
            <th scope="col">Client</th>
            <th scope="col">{when === "start" ? "Next visit" : "Finished"}</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {jobs.map((j) => (
            <tr key={j.id}>
              <td className="mono">
                <Link className="row-link" href={`/admin/jobs/${j.id}`}>{j.name}</Link>
                {j.is_emergency ? <span className="pill pill-cancelled" style={{ marginLeft: 6 }}>Emergency</span> : null}
              </td>
              <td>{j.client_name ?? j.email}</td>
              <td>{when === "done" ? formatDateLong(j.done_at) : j.start ? formatDateLong(j.start) : "Date pending"}</td>
              <td><StatusPill status={j.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

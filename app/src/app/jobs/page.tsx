import Link from "next/link";
import { redirect } from "next/navigation";
import StatusPill from "@/components/StatusPill";
import ScheduleWork from "@/components/ScheduleWork";
import { currentUser } from "@/lib/auth";
import { formatDateLong } from "@/lib/availability";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "Upcoming work" };

/**
 * C8: jobs not yet finished, soonest first. Drafts live in C18. "Under
 * review" is listed here too (as "Being checked"): v0.7's C8 stops at In
 * progress and C9 starts at Completed, which would make a job vanish from
 * both while the office checks it. Flagged to Steve in the implementation plan.
 */
export default async function UpcomingPage({ searchParams }: { searchParams: Promise<{ missing?: string }> }) {
  const user = await currentUser();
  if (!user) redirect("/login");
  const { missing } = await searchParams;
  const d = await db();
  const { results } = await d
    .prepare(
      `SELECT id, name, status, changes_requested_at,
              /* C14-19: the next visit still to come */ COALESCE(
                (SELECT MIN(v.start) FROM job_visits v
                  WHERE v.job_id = jobs.id AND v.status = 'booked' AND v.start + v.duration_min * 60 > unixepoch()
                    AND COALESCE(jobs.confirmed_start, jobs.proposed_start) + COALESCE(jobs.duration_min, 60) * 60 <= unixepoch()),
                COALESCE(confirmed_start, proposed_start)) AS start
         FROM jobs WHERE user_id = ? AND status IN ('Requested','Proposed','Confirmed','In progress','Under review','Completed')
        ORDER BY start IS NULL, start`,
    )
    .bind(user.id)
    .all<{ id: string; name: string; status: string; changes_requested_at: number | null; start: number | null }>();
  const drafts = await d
    .prepare("SELECT COUNT(*) AS n FROM jobs WHERE user_id = ? AND status = 'Draft'")
    .bind(user.id)
    .first<{ n: number }>();

  return (
    <div className="stack">
      <div className="section-head">
        <h1>Upcoming work</h1>
        <ScheduleWork drafts={drafts?.n ?? 0} />
      </div>
      {missing && <div className="msg msg-info" role="status">That job could not be found.</div>}
      <p className="btn-row">
        <Link href="/jobs/history">Work history</Link>
        {(drafts?.n ?? 0) > 0 && <Link href="/jobs/drafts">Drafts ({drafts!.n})</Link>}
      </p>
      {!results?.length ? (
        <div className="card empty">
          {/* C8-04: one Schedule work button on the page, top right. */}
          <p style={{ marginBottom: 0 }}>Nothing coming up. Use Schedule work to ask for something.</p>
        </div>
      ) : (
        <div className="card table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Job</th>
                <th scope="col">Date</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {results.map((j) => {
                const needsYou = j.status === "Proposed" && !j.changes_requested_at;
                return (
                  <tr key={j.id}>
                    <td className="mono"><Link className="row-link" href={`/jobs/${j.id}`}>{j.name}</Link></td>
                    <td>{j.start && j.status !== "Requested" ? formatDateLong(j.start) : "Date pending"}</td>
                    <td>
                      {needsYou ? (
                        <span className="pill pill-requested"><span aria-hidden="true">!</span>Needs your approval</span>
                      ) : j.status === "Under review" ? (
                        <span className="pill pill-progress"><span aria-hidden="true">◐</span>Being checked</span>
                      ) : (
                        <StatusPill status={j.status} client />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

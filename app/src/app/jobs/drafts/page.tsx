import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { formatDay } from "@/lib/availability";
import { stepName } from "@/lib/clientjob";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "Drafts" };

/** C18: unfinished jobs, laid out like the work history. */
export default async function DraftsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; deleted?: string }>;
}) {
  const user = await currentUser();
  if (!user) redirect("/login");
  const { saved, deleted } = await searchParams;
  const d = await db();
  const { results } = await d
    .prepare("SELECT id, name, draft_step, updated_at FROM jobs WHERE user_id = ? AND status = 'Draft' ORDER BY updated_at DESC")
    .bind(user.id)
    .all<{ id: string; name: string; draft_step: number; updated_at: number }>();

  return (
    <div className="stack">
      <h1>Drafts</h1>
      {saved && <div className="msg msg-ok" role="status">{saved} is saved. Continue it whenever you like.</div>}
      {deleted && <div className="msg msg-ok" role="status">{deleted} has been deleted.</div>}
      {!results?.length ? (
        <div className="card empty">
          <p>No drafts. Everything you have started has been sent.</p>
          <Link className="btn btn-primary" href="/jobs/new">Start a new job</Link>
        </div>
      ) : (
        <div className="card table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Job</th>
                <th scope="col">Last saved</th>
                <th scope="col">Step reached</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {results.map((j) => (
                <tr key={j.id}>
                  <td className="mono">{j.name}</td>
                  <td>{formatDay(j.updated_at)}</td>
                  <td>{j.draft_step} of 3 · {stepName(j.draft_step)}</td>
                  <td>
                    <div className="btn-row">
                      <Link className="btn btn-primary" href={`/jobs/${j.id}/edit?step=${j.draft_step}`}>Continue</Link>
                      <Link className="btn btn-secondary" href={`/jobs/${j.id}/delete`}>Delete</Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

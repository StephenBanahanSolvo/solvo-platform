import Link from "next/link";
import { redirect } from "next/navigation";
import StatusPill from "@/components/StatusPill";
import { currentUser } from "@/lib/auth";
import { formatDay } from "@/lib/availability";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "To-do list" };

type Item = { id: string; text: string; done_at: number | null; job_id: string | null; job_name: string | null; job_status: string | null; created_at: number };

/**
 * C12: reminders of things to get done one day, visible to Solvo so they can
 * suggest work during visits (C12-01). Tick items off (C12-03), or turn one or
 * several into a job (C12-02, and PD-002's bundling: small items can go in
 * one job). An item linked to a job shows that job's status, not a tick.
 */
export default async function TodoPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const user = await currentUser();
  if (!user) redirect("/login");
  const { ok, error } = await searchParams;
  const d = await db();
  const { results } = await d
    .prepare(
      `SELECT t.id, t.text, t.done_at, t.job_id, j.name AS job_name, j.status AS job_status, t.created_at
         FROM todo_items t LEFT JOIN jobs j ON j.id = t.job_id
        WHERE t.user_id = ? ORDER BY t.created_at DESC`,
    )
    .bind(user.id)
    .all<Item>();
  const all = results ?? [];
  const open = all.filter((i) => !i.done_at && !i.job_id);
  const inJobs = all.filter((i) => i.job_id && !["Completed", "Paid"].includes(i.job_status ?? ""));
  const done = all.filter((i) => (i.done_at && !i.job_id) || (i.job_id && ["Completed", "Paid"].includes(i.job_status ?? "")));

  return (
    <div className="stack">
      <h1>To-do list</h1>
      <p className="muted">
        Jot down anything you would like done one day, big or small. Solvo can see this list, so we can suggest work when
        we visit. Nothing here is booked until you turn it into a job.
      </p>
      {ok && <div className="msg msg-ok" role="status">{ok}</div>}
      {error && <div className="msg msg-error" role="alert">{error}</div>}

      <form method="post" action="/api/todo" className="card inline-fields">
        <input type="hidden" name="action" value="add" />
        <div className="field" style={{ flex: "1 1 18rem" }}>
          <label htmlFor="text">Add a reminder</label>
          <input id="text" name="text" type="text" required maxLength={300} placeholder="e.g. Bathroom extractor fan is noisy" />
        </div>
        <button className="btn btn-primary" type="submit">Add</button>
      </form>

      <section>
        <h2>To do ({open.length})</h2>
        {!open.length ? (
          <div className="card empty"><p>Nothing on the list.</p></div>
        ) : (
          <form method="post" action="/api/todo" className="card stack">
            <ul style={{ listStyle: "none", padding: 0, margin: 0 }} className="stack">
              {open.map((i) => (
                <li key={i.id} className="inline-fields" style={{ justifyContent: "space-between" }}>
                  <label className="checkbox" style={{ marginBottom: 0, flex: "1 1 14rem" }}>
                    <input type="checkbox" name="ids" value={i.id} />
                    <span>{i.text} <span className="muted">· {formatDay(i.created_at)}</span></span>
                  </label>
                  <span className="btn-row">
                    <button className="btn btn-secondary" type="submit" name="one" value={`done:${i.id}`}>Tick off</button>
                    <button className="btn btn-secondary" type="submit" name="one" value={`job:${i.id}`}>Make this a job</button>
                    <button className="btn btn-secondary" type="submit" name="one" value={`delete:${i.id}`}>Delete</button>
                  </span>
                </li>
              ))}
            </ul>
            {open.length > 1 && (
              <div>
                <p className="hint muted">Several small things? Tick the boxes and put them in one job.</p>
                <button className="btn btn-primary" type="submit" name="action" value="bundle">Make one job from the ticked items</button>
              </div>
            )}
          </form>
        )}
      </section>

      {inJobs.length > 0 && (
        <section>
          <h2>Turned into jobs</h2>
          <ul className="card">
            {inJobs.map((i) => (
              <li key={i.id}>
                {i.text} → <Link className="mono" href={`/jobs/${i.job_id}`}>{i.job_name}</Link> {i.job_status && <StatusPill status={i.job_status} client />}
              </li>
            ))}
          </ul>
        </section>
      )}

      {done.length > 0 && (
        <section>
          <h2>Done ({done.length})</h2>
          <form method="post" action="/api/todo">
            <ul className="card">
              {done.map((i) => (
                <li key={i.id}>
                  <s>{i.text}</s>
                  {i.job_id ? (
                    <>
                      {" "}— <Link className="mono" href={`/jobs/${i.job_id}`}>{i.job_name}</Link>
                    </>
                  ) : (
                    <button className="btn btn-secondary" type="submit" name="one" value={`undo:${i.id}`} style={{ marginLeft: 8 }}>Put back</button>
                  )}
                </li>
              ))}
            </ul>
          </form>
        </section>
      )}
    </div>
  );
}

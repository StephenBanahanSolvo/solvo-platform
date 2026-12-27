import type { JobMedia, JobTask } from "@/lib/jobview";

const TAG_WORDS: Record<string, string> = { before: "Before", during: "During", after: "After" };

/**
 * A6-05 / A6-11 / BR-51: staff media on a job as one Select form. Tick
 * items, then retag them, hide or show them, or flag them Important in one
 * go; captions are edited in place and saved together. A6-21: move them to
 * another task, or delete them for good. Plain HTML: each button posts the
 * same form with its own `action`.
 */
export default function StaffMediaSelect({
  jobId,
  media,
  canUnflag,
  tasks = [],
  back,
}: {
  jobId: string;
  media: JobMedia[];
  canUnflag: boolean;
  tasks?: Pick<JobTask, "id" | "name">[];
  back?: "admin";
}) {
  const taskName = (id: string | null) => tasks.find((t) => t.id === id)?.name ?? null;
  return (
    <form method="post" action={`/api/work/${jobId}/media`} className="stack">
      {back && <input type="hidden" name="back" value={back} />}
      <ul className="media-grid" style={{ listStyle: "none", padding: 0 }}>
        {media.map((m) => (
          <li key={m.id} className="media-tile">
            {m.kind === "photo" ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/m/${m.id}`} alt={m.caption ?? "Job photo"} loading="lazy" />
            ) : m.kind === "video" ? (
              <video preload="metadata" muted playsInline src={`/m/${m.id}`} />
            ) : (
              <audio controls preload="none" src={`/m/${m.id}`} style={{ width: "100%" }} />
            )}
            <div className="stack" style={{ gap: "0.35rem", padding: "0.4rem" }}>
              <label className="checkbox" style={{ marginBottom: 0 }}>
                <input type="checkbox" name="media_id" value={m.id} /> Select
              </label>
              <div>
                {m.tag && <span className="pill pill-completed">{TAG_WORDS[m.tag]}</span>}{" "}
                {m.important ? <span className="pill pill-cancelled"><span aria-hidden="true">★</span>Important</span> : null}{" "}
                {!m.client_visible && <span className="pill pill-cancelled">Hidden from client</span>}
              </div>
              {tasks.length > 0 && <div className="muted" style={{ fontSize: "0.85rem" }}>{taskName(m.task_id) ? `Task: ${taskName(m.task_id)}` : "No task"}</div>}
              <input type="hidden" name="all_id" value={m.id} />
              <label htmlFor={`caption_${m.id}`} className="visually-hidden">Caption</label>
              <input id={`caption_${m.id}`} name={`caption_${m.id}`} type="text" maxLength={300} defaultValue={m.caption ?? ""} placeholder="Caption" />
            </div>
          </li>
        ))}
      </ul>
      <p className="muted">With the ticked items:</p>
      <div className="inline-fields">
        <button className="btn btn-secondary" name="action" value="tag_before">Before</button>
        <button className="btn btn-secondary" name="action" value="tag_during">During</button>
        <button className="btn btn-secondary" name="action" value="tag_after">After</button>
        <button className="btn btn-secondary" name="action" value="tag_none">No tag</button>
        <button className="btn btn-secondary" name="action" value="hide">Hide from client</button>
        <button className="btn btn-secondary" name="action" value="show">Show to client</button>
        <button className="btn btn-secondary" name="action" value="important">Mark Important</button>
        {canUnflag && <button className="btn btn-secondary" name="action" value="unimportant">Remove Important</button>}
      </div>
      {tasks.length > 0 && (
        <div className="inline-fields">
          <div className="field">
            <label htmlFor={`move-task-${jobId}`}>Move the ticked items to</label>
            <select id={`move-task-${jobId}`} name="task_target" defaultValue="">
              <option value="">Choose a task…</option>
              {tasks.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
              <option value="none">No task (the job's own photos)</option>
            </select>
          </div>
          <button className="btn btn-secondary" name="action" value="move_task">Move</button>
        </div>
      )}
      <div>
        <button className="btn" name="action" value="captions">Save captions</button>
      </div>
      <details>
        <summary>Delete the ticked items…</summary>
        <div className="stack" style={{ marginTop: "0.5rem" }}>
          <p className="hint">Deleted for good, for everyone. Items marked Important cannot be deleted until Important is removed.</p>
          <label className="checkbox">
            <input type="checkbox" name="confirm_delete" value="1" /> Yes, delete them for good
          </label>
          <div>
            <button className="btn btn-danger" name="action" value="delete">Delete</button>
          </div>
        </div>
      </details>
    </form>
  );
}

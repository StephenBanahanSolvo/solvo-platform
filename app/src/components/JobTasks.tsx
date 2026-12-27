import JobMediaGrid from "@/components/JobMediaGrid";
import MediaUploader from "@/components/MediaUploader";
import VoiceRecorder from "@/components/VoiceRecorder";
import type { JobMedia, JobTask } from "@/lib/jobview";

const STATUS_WORDS = { open: "To do", done: "Done", not_done: "Not done" } as const;

/**
 * C16-07, A6-15, C14-15: a job's tasks, each with its own photos, videos and voice notes.
 *   edit   — the client's request (step 2): add, change, remove, attach files.
 *   site   — on site: checklist with Done / Not done (reason), and files per task.
 *   view   — read-only (client job page, office, report).
 */
export default function JobTasks({
  jobId,
  tasks,
  media,
  mode,
  back,
  propertyId,
  maxSeconds = 60,
  showVisibility = false,
  showStatus = true,
  staffEdit = false,
}: {
  jobId: string;
  tasks: JobTask[];
  media: JobMedia[];
  mode: "edit" | "site" | "view";
  back: string;
  propertyId?: string | null;
  maxSeconds?: number;
  showVisibility?: boolean;
  showStatus?: boolean;
  /** A2-21, A6-20: staff can add, change, remove or split into tasks, in the office or on site. */
  staffEdit?: boolean;
}) {
  const canChange = mode === "edit" || staffEdit;
  const addForm = (first: boolean) => (
    <form method="post" action={`/api/jobs/${jobId}/tasks`} className="stack">
      <input type="hidden" name="action" value="add" />
      <input type="hidden" name="back" value={back} />
      <div className="field">
        <label htmlFor="task-name">{first ? "First task" : "Task"}</label>
        <input id="task-name" name="name" type="text" maxLength={120} required placeholder="e.g. Fix the dripping kitchen tap" />
      </div>
      <div className="field">
        <label htmlFor="task-desc">Details (optional)</label>
        <textarea id="task-desc" name="description" rows={2} maxLength={1000} />
      </div>
      <button className="btn btn-secondary" type="submit">+ Add task</button>
    </form>
  );
  if (!tasks.length && mode !== "edit") {
    if (!staffEdit) return null;
    // A2-21, A6-20: a job sent without tasks can be split into tasks by staff.
    return (
      <details className="card stack collapse-card" id="add-task">
        <summary>Split this job into tasks</summary>
        <p className="muted">
          Add each piece of work as a task. They become a checklist on site, with photos and voice notes on each, and the client sees them on
          their job page.{mode === "view" ? " Before the proposal is sent, its lines start from the tasks." : ""}
        </p>
        {addForm(true)}
      </details>
    );
  }
  const open = tasks.filter((t) => t.status === "open").length;
  const openId =
    mode === "site" ? tasks.find((t) => t.status === "open")?.id : mode === "edit" ? tasks[tasks.length - 1]?.id : undefined;
  return (
    <section className="stack" id="tasks" aria-labelledby="tasks-h">
      <h2 id="tasks-h">
        Tasks{tasks.length ? ` (${tasks.length})` : ""}
        {mode === "site" && tasks.length ? <span className="muted" style={{ fontWeight: 400, fontSize: "1rem" }}> · {open ? `${open} to do` : "all ticked off"}</span> : null}
      </h2>
      {mode === "edit" && (
        <p className="muted">
          Several small things to do? List each one as a task, with its own photos or a voice note, instead of asking for a job for each.
        </p>
      )}
      {tasks.map((t, i) => {
        const files = media.filter((m) => m.task_id === t.id);
        return (
          // X-21: each task folds under its heading. On site the first task still to do starts open; in a
          // request the newest one; elsewhere they start closed, so a job with many tasks stays short on a phone.
          <details key={t.id} className="card fold task-fold" id={`task-${t.id}`} open={t.id === openId}>
            <summary>
              <h3>
                {i + 1}. {t.name}
              </h3>
              <span className="task-fold-meta">
                {files.length > 0 && <span className="fold-count">{files.length} file{files.length === 1 ? "" : "s"}</span>}
                {showStatus && mode !== "edit" && (
                  <span className={`pill ${t.status === "done" ? "pill-confirmed" : t.status === "not_done" ? "pill-cancelled" : "pill-requested"}`}>{STATUS_WORDS[t.status]}</span>
                )}
                <span className="fold-arrow" aria-hidden="true" />
              </span>
            </summary>
            <div className="stack fold-body">
            {t.description && <p style={{ whiteSpace: "pre-wrap", margin: 0 }}>{t.description}</p>}
            {t.status === "not_done" && t.reason && (
              <p className="muted" style={{ margin: 0 }}>
                Not done: {t.reason}
              </p>
            )}
            {(files.length > 0 || mode === "view") && <JobMediaGrid media={files} showVisibility={showVisibility} empty="No photos for this task." />}

            {canChange && (
              <>
                {mode === "edit" && propertyId && (
                  <div className="grid">
                    <MediaUploader propertyId={propertyId} jobId={jobId} taskId={t.id} maxSeconds={maxSeconds} label={`Photos or videos for “${t.name}”`} />
                    <VoiceRecorder jobId={jobId} taskId={t.id} label="Record a voice note for this task" />
                  </div>
                )}
                <details>
                  <summary>Change or remove this task</summary>
                  <form method="post" action={`/api/jobs/${jobId}/tasks`} className="stack" style={{ marginTop: "0.75rem" }}>
                    <input type="hidden" name="task_id" value={t.id} />
                    <input type="hidden" name="back" value={back} />
                    <div className="field">
                      <label htmlFor={`tn-${t.id}`}>Task</label>
                      <input id={`tn-${t.id}`} name="name" type="text" defaultValue={t.name} maxLength={120} required />
                    </div>
                    <div className="field">
                      <label htmlFor={`td-${t.id}`}>Details (optional)</label>
                      <textarea id={`td-${t.id}`} name="description" defaultValue={t.description ?? ""} rows={2} maxLength={1000} />
                    </div>
                    <div className="btn-row">
                      <button className="btn btn-secondary" type="submit" name="action" value="edit">Save task</button>
                      <button className="btn btn-danger" type="submit" name="action" value="remove">Remove task</button>
                    </div>
                  </form>
                </details>
              </>
            )}

            {mode === "site" && (
              <>
                {t.status === "open" ? (
                  <div className="stack">
                    <form method="post" action={`/api/jobs/${jobId}/tasks`}>
                      <input type="hidden" name="action" value="done" />
                      <input type="hidden" name="task_id" value={t.id} />
                      <input type="hidden" name="back" value={back} />
                      <button className="btn btn-primary" type="submit">✓ Done</button>
                    </form>
                    <details>
                      <summary>Not done</summary>
                      <form method="post" action={`/api/jobs/${jobId}/tasks`} className="inline-fields" style={{ marginTop: "0.5rem" }}>
                        <input type="hidden" name="action" value="not_done" />
                        <input type="hidden" name="task_id" value={t.id} />
                        <input type="hidden" name="back" value={back} />
                        <div className="field">
                          <label htmlFor={`tr-${t.id}`}>Why not?</label>
                          <input id={`tr-${t.id}`} name="reason" type="text" maxLength={300} required placeholder="e.g. needs a part, booked separately" />
                        </div>
                        <button className="btn btn-secondary" type="submit">Mark not done</button>
                      </form>
                    </details>
                  </div>
                ) : (
                  <form method="post" action={`/api/jobs/${jobId}/tasks`}>
                    <input type="hidden" name="action" value="reopen" />
                    <input type="hidden" name="task_id" value={t.id} />
                    <input type="hidden" name="back" value={back} />
                    <button className="btn btn-secondary" type="submit">Undo</button>
                  </form>
                )}
                {/* A6-16: photos, video and voice notes go on the task itself. */}
                {propertyId && (
                  <div className="grid task-capture">
                    <MediaUploader propertyId={propertyId} jobId={jobId} taskId={t.id} maxSeconds={maxSeconds} staffOptions label="Photos and video" />
                    <VoiceRecorder jobId={jobId} taskId={t.id} label="Voice note for this task" />
                  </div>
                )}
              </>
            )}
            </div>
          </details>
        );
      })}

      {mode === "edit" && (
        <div className="card stack">
          <h3 style={{ margin: 0 }}>{tasks.length ? "Add another task" : "Add a task"}</h3>
          {addForm(false)}
        </div>
      )}
      {mode !== "edit" && staffEdit && (
        <details className="card stack collapse-card" id="add-task">
          <summary>Add another task</summary>
          {addForm(false)}
        </details>
      )}
    </section>
  );
}

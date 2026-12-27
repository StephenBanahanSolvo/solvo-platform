import { NextRequest } from "next/server";
import { audit } from "@/lib/audit";
import { currentUser } from "@/lib/auth";
import { db, now, ulid } from "@/lib/db";
import { redirectTo, str } from "@/lib/http";
import { actorFor } from "@/lib/jobs";

export const dynamic = "force-dynamic";

/** Where a client may still change the task list (C16-07). */
const CLIENT_EDITABLE = ["Draft", "Requested"];
/** Where staff may change the list or tick tasks off (A6-15). */
const STAFF_EDITABLE = ["Draft", "Requested", "Proposed", "Confirmed", "In progress", "Under review"];

/**
 * C16-07: add, change or remove a task on a request.
 * A6-15: on site, mark a task done, not done (with a reason) or open again.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");
  const { id } = await params;
  const d = await db();
  const job = await d.prepare("SELECT id, user_id, status FROM jobs WHERE id = ?").bind(id).first<{ id: string; user_id: string; status: string }>();
  const actor = job ? await actorFor(user, job) : null;
  if (!job || !actor) return redirectTo("/dashboard");
  const form = await req.formData();
  const action = str(form.get("action"));
  const backRaw = str(form.get("back"));
  const back = new RegExp(`^/(jobs/${id}/edit\\?step=2|jobs/${id}|work/${id}|admin/jobs/${id})$`).test(backRaw)
    ? backRaw
    : actor === "client"
      ? `/jobs/${id}`
      : `/work/${id}`;
  // A6-18: come back to the task that was changed, not the top of the list.
  const anchorId = str(form.get("task_id"));
  const go = (k: "ok" | "error", m: string) =>
    redirectTo(`${back}${back.includes("?") ? "&" : "?"}${k}=${encodeURIComponent(m)}#${anchorId && action !== "remove" ? `task-${anchorId}` : "tasks"}`);
  const t = now();
  const editable = actor === "client" ? CLIENT_EDITABLE.includes(job.status) : STAFF_EDITABLE.includes(job.status);
  const taskId = str(form.get("task_id"));
  const task = taskId ? await d.prepare("SELECT id, name FROM job_tasks WHERE id = ? AND job_id = ?").bind(taskId, id).first<{ id: string; name: string }>() : null;

  if (action === "add" || action === "edit") {
    if (!editable) return go("error", "The tasks can no longer be changed here. Send Solvo a message instead.");
    const name = str(form.get("name")).trim().slice(0, 120);
    const description = str(form.get("description")).trim().slice(0, 1000) || null;
    if (!name) return go("error", "Give the task a short name.");
    if (action === "add") {
      const n = await d.prepare("SELECT COUNT(*) n, COALESCE(MAX(sort_order), -1) m FROM job_tasks WHERE job_id = ?").bind(id).first<{ n: number; m: number }>();
      if ((n?.n ?? 0) >= 30) return go("error", "A request can hold up to 30 tasks.");
      await d
        .prepare("INSERT INTO job_tasks (id, job_id, sort_order, name, description, created_by) VALUES (?, ?, ?, ?, ?, ?)")
        .bind(ulid(), id, (n?.m ?? -1) + 1, name, description, user.id)
        .run();
      return go("ok", `Task added: ${name}. You can add photos or a voice note to it.`);
    }
    if (!task) return go("error", "That task is gone.");
    await d.prepare("UPDATE job_tasks SET name = ?, description = ?, updated_at = ? WHERE id = ?").bind(name, description, t, task.id).run();
    return go("ok", "Task saved.");
  }

  if (action === "remove") {
    if (!editable) return go("error", "The tasks can no longer be changed here.");
    if (!task) return go("error", "That task is gone.");
    // Its photos stay with the job; they are just no longer filed under the task.
    await d.batch([
      d.prepare("UPDATE media SET task_id = NULL WHERE task_id = ?").bind(task.id),
      d.prepare("DELETE FROM job_tasks WHERE id = ?").bind(task.id),
    ]);
    return go("ok", `Task removed: ${task.name}. Its photos stay on the job.`);
  }

  if (action === "done" || action === "not_done" || action === "reopen") {
    if (actor === "client") return go("error", "Only Solvo marks tasks done.");
    if (!["In progress", "Under review"].includes(job.status)) return go("error", "Tasks are ticked off while the job is in progress.");
    if (!task) return go("error", "That task is gone.");
    const reason = str(form.get("reason")).trim().slice(0, 300);
    if (action === "not_done" && !reason) return go("error", "Say briefly why it was not done.");
    const status = action === "reopen" ? "open" : action;
    await d
      .prepare("UPDATE job_tasks SET status = ?, reason = ?, done_by = ?, done_at = ?, updated_at = ? WHERE id = ?")
      .bind(status, action === "not_done" ? reason : null, action === "reopen" ? null : user.id, action === "reopen" ? null : t, t, task.id)
      .run();
    await audit(user, "job", id, `task:${status}`, { task: task.name, reason: reason || undefined });
    return go("ok", action === "done" ? `Done: ${task.name}.` : action === "not_done" ? `Not done: ${task.name}.` : `Reopened: ${task.name}.`);
  }
  return go("error", "Unknown action.");
}

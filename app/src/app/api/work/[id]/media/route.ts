import { NextRequest } from "next/server";
import { auditStmt } from "@/lib/audit";
import { isOffice } from "@/lib/authz";
import { db, env, now } from "@/lib/db";
import { redirectTo, str } from "@/lib/http";
import { staffJob } from "@/lib/workjob";

export const dynamic = "force-dynamic";

const TAGS = ["before", "during", "after"];

/**
 * A6-05 / BR-37 / A6-11 / BR-51: act on one or several of a job's media items.
 * The work page's Select form posts the ticked `media_id`s with one `action`:
 * tag_before|tag_during|tag_after|tag_none, hide, show, important, unimportant,
 * captions (reads caption_<id> for every listed item), or the single-item
 * `visible` toggle kept for older forms. Any staff member may flag Important;
 * only Owner or Office may unflag, and every unflag is written to the audit log.
 * A6-21: move_task (to the task in task_target, or "none") and delete (needs
 * confirm_delete; never an Important item, never the client's own uploads),
 * while the job is booked, in progress or under review.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await staffJob(id);
  if (!ctx) return redirectTo("/work");
  const form = await req.formData();
  const back = str(form.get("back")) === "admin" ? `/admin/jobs/${id}?open=media` : `/work/${id}`;
  const action = str(form.get("action"));
  // Captions save every listed item; the other actions apply to the ticked ones.
  const ids = form.getAll(action === "captions" ? "all_id" : "media_id").map((v) => String(v)).filter(Boolean).slice(0, 200);
  if (!ids.length) return redirectTo(`${back}${back.includes("?") ? "&" : "?"}error=${encodeURIComponent("Tick at least one item first.")}#media`);
  const d = await db();
  const t = now();
  const fail = (m: string) => redirectTo(`${back}${back.includes("?") ? "&" : "?"}error=${encodeURIComponent(m)}#media`);

  if (action === "move_task" || action === "delete") {
    if (!["Confirmed", "In progress", "Under review"].includes(ctx.job.status))
      return fail("Photos and videos can be moved or deleted only until the job is invoiced.");
    const marks = ids.map(() => "?").join(",");
    const { results } = await d
      .prepare(`SELECT id, r2_key, important, owner_user_id FROM media WHERE job_id = ? AND id IN (${marks})`)
      .bind(id, ...ids)
      .all<{ id: string; r2_key: string; important: number; owner_user_id: string | null }>();
    // The client's own uploads stay as they sent them.
    const items = (results ?? []).filter((m) => m.owner_user_id !== ctx.job.user_id);
    if (!items.length) return fail("None of the ticked items can be changed here.");

    if (action === "move_task") {
      const target = str(form.get("task_target"));
      if (!target) return fail("Choose the task to move them to.");
      let taskId: string | null = null;
      if (target !== "none") {
        const task = await d.prepare("SELECT id FROM job_tasks WHERE id = ? AND job_id = ?").bind(target, id).first<{ id: string }>();
        if (!task) return fail("That task is gone.");
        taskId = task.id;
      }
      await d.batch([
        ...items.map((m) => d.prepare("UPDATE media SET task_id = ?, updated_at = ? WHERE id = ? AND job_id = ?").bind(taskId, t, m.id, id)),
        await auditStmt(ctx.user, "job", id, "media:move_task", { media: items.map((m) => m.id), task: taskId }),
      ]);
      return redirectTo(`${back}${back.includes("?") ? "&" : "?"}ok=${encodeURIComponent(`Moved ${items.length === 1 ? "1 item" : `${items.length} items`}.`)}#media`);
    }

    if (str(form.get("confirm_delete")) !== "1") return fail('Tick "Yes, delete them for good" to confirm.');
    if (items.some((m) => m.important)) return fail("An Important item cannot be deleted. Remove Important first.");
    const e = await env();
    for (const m of items) {
      try {
        await e.MEDIA.delete(m.r2_key);
      } catch {
        // Already gone is fine; the row still goes.
      }
    }
    await d.batch([
      ...items.map((m) => d.prepare("DELETE FROM media WHERE id = ? AND job_id = ?").bind(m.id, id)),
      await auditStmt(ctx.user, "job", id, "media:delete", { media: items.map((m) => m.id) }),
    ]);
    return redirectTo(`${back}${back.includes("?") ? "&" : "?"}ok=${encodeURIComponent(`Deleted ${items.length === 1 ? "1 item" : `${items.length} items`}.`)}#media`);
  }

  const stmts: D1PreparedStatement[] = [];
  for (const mid of ids) {
    if (action === "visible") {
      stmts.push(d.prepare("UPDATE media SET client_visible = 1 - client_visible, updated_at = ? WHERE id = ? AND job_id = ?").bind(t, mid, id));
      stmts.push(await auditStmt(ctx.user, "job", id, "media:visibility", { media: mid }));
    } else if (action === "hide" || action === "show") {
      stmts.push(d.prepare("UPDATE media SET client_visible = ?, updated_at = ? WHERE id = ? AND job_id = ?").bind(action === "show" ? 1 : 0, t, mid, id));
      stmts.push(await auditStmt(ctx.user, "job", id, "media:visibility", { media: mid, visible: action === "show" }));
    } else if (action.startsWith("tag_")) {
      const tag = action.slice(4);
      stmts.push(d.prepare("UPDATE media SET tag = ?, updated_at = ? WHERE id = ? AND job_id = ?").bind(TAGS.includes(tag) ? tag : null, t, mid, id));
    } else if (action === "important") {
      stmts.push(d.prepare("UPDATE media SET important = 1, updated_at = ? WHERE id = ? AND job_id = ?").bind(t, mid, id));
      stmts.push(await auditStmt(ctx.user, "job", id, "media:important", { media: mid }));
    } else if (action === "unimportant") {
      if (!isOffice(ctx.user)) return redirectTo(`${back}${back.includes("?") ? "&" : "?"}error=${encodeURIComponent("Only the owner or the office can remove Important.")}#media`);
      stmts.push(d.prepare("UPDATE media SET important = 0, updated_at = ? WHERE id = ? AND job_id = ? AND important = 1").bind(t, mid, id));
      stmts.push(await auditStmt(ctx.user, "job", id, "media:unimportant", { media: mid }));
    } else if (action === "captions") {
      const caption = str(form.get(`caption_${mid}`)).slice(0, 300);
      stmts.push(d.prepare("UPDATE media SET caption = ?, updated_at = ? WHERE id = ? AND job_id = ?").bind(caption || null, t, mid, id));
    }
  }
  if (stmts.length) await d.batch(stmts);
  return redirectTo(`${back}${back.includes("?") ? "&" : "?"}ok=Saved.#media`);
}

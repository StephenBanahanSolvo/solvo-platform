import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { auditStmt } from "@/lib/audit";
import { db, now, ulid } from "@/lib/db";
import { redirectTo, str } from "@/lib/http";
import { jobName, nextJobSeq } from "@/lib/jobs";

export const dynamic = "force-dynamic";

/** C12: add, tick off, put back, delete, or turn one or several items into a new draft job. */
export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");
  const form = await req.formData();
  const go = (k: "ok" | "error", m: string) => redirectTo(`/todo?${k}=${encodeURIComponent(m)}`);
  const d = await db();
  const t = now();

  const one = str(form.get("one"));
  let action = str(form.get("action"));
  let ids = form.getAll("ids").map((v) => (typeof v === "string" ? v : ""));
  if (one) {
    const [a, id] = one.split(":");
    action = a;
    ids = [id];
  }

  if (action === "add") {
    const text = str(form.get("text")).slice(0, 300);
    if (!text) return go("error", "Write the reminder first.");
    const home = await d.prepare("SELECT id FROM properties WHERE user_id = ? ORDER BY created_at LIMIT 1").bind(user.id).first<{ id: string }>();
    await d.prepare("INSERT INTO todo_items (id, user_id, property_id, text) VALUES (?, ?, ?, ?)").bind(ulid(), user.id, home?.id ?? null, text).run();
    return go("ok", "Added.");
  }
  if (!ids.length) return go("error", "Tick at least one item.");
  const ph = ids.map(() => "?").join(",");
  const { results: items } = await d
    .prepare(`SELECT id, text, property_id FROM todo_items WHERE user_id = ? AND id IN (${ph}) AND job_id IS NULL ORDER BY created_at`)
    .bind(user.id, ...ids)
    .all<{ id: string; text: string; property_id: string | null }>();
  const mine = items ?? [];
  if (!mine.length) return go("error", "Those items are no longer on your list.");
  const own = mine.map((i) => i.id);
  const own_ph = own.map(() => "?").join(",");

  if (action === "done") {
    await d.prepare(`UPDATE todo_items SET done_at = ?, updated_at = ? WHERE id IN (${own_ph})`).bind(t, t, ...own).run();
    return go("ok", "Ticked off.");
  }
  if (action === "undo") {
    await d.prepare(`UPDATE todo_items SET done_at = NULL, updated_at = ? WHERE id IN (${own_ph})`).bind(t, ...own).run();
    return go("ok", "Put back on the list.");
  }
  if (action === "delete") {
    await d.prepare(`DELETE FROM todo_items WHERE id IN (${own_ph})`).bind(...own).run();
    return go("ok", "Deleted.");
  }
  if (action === "job" || action === "bundle") {
    // C12-02: a new draft with the reminder text as its description, then C15.
    const seq = await nextJobSeq(user.id);
    const id = ulid();
    const description = mine.length === 1 ? mine[0].text : mine.map((i) => `- ${i.text}`).join("\n");
    const home = mine[0].property_id ?? (await d.prepare("SELECT id FROM properties WHERE user_id = ? ORDER BY created_at LIMIT 1").bind(user.id).first<{ id: string }>())?.id ?? null;
    await d.batch([
      d
        .prepare("INSERT INTO jobs (id, user_id, property_id, job_seq, name, status, draft_step, created_by, client_note, client_home) VALUES (?, ?, ?, ?, ?, 'Draft', 1, ?, ?, 1)")
        .bind(id, user.id, home, seq, jobName(user.client_code, seq), user.id, description),
      d.prepare(`UPDATE todo_items SET job_id = ?, updated_at = ? WHERE id IN (${own_ph})`).bind(id, t, ...own),
      d.prepare("INSERT INTO job_events (id, job_id, from_status, to_status, by_user_id, note) VALUES (?, ?, NULL, 'Draft', ?, 'Started from the to-do list')").bind(ulid(), id, user.id),
      await auditStmt(user, "job", id, "create:todo", { items: own.length }),
    ]);
    return redirectTo(`/jobs/${id}/edit?step=1`);
  }
  return go("error", "Unknown action.");
}

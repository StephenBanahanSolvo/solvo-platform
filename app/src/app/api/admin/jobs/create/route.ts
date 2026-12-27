import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { auditStmt } from "@/lib/audit";
import { isOffice } from "@/lib/authz";
import { db, ulid } from "@/lib/db";
import { redirectTo, str } from "@/lib/http";
import { jobName, nextJobSeq } from "@/lib/jobs";

export const dynamic = "force-dynamic";

/** A2-01: create a job for a client. Named as usual (J-03); opened in A2 to propose. */
export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");
  if (!isOffice(user)) return redirectTo("/dashboard?denied=1");
  const form = await req.formData();
  const d = await db();
  // From the job form a property is chosen; from a client's to-do list (A4-07)
  // only the client is known, so their first property is used.
  const prop = str(form.get("property_id"))
    ? await d
        .prepare("SELECT p.id, p.access_notes, u.id AS user_id, u.client_code FROM properties p JOIN users u ON u.id = p.user_id WHERE p.id = ?")
        .bind(str(form.get("property_id")))
        .first<{ id: string; access_notes: string | null; user_id: string; client_code: string | null }>()
    : await d
        .prepare("SELECT p.id, p.access_notes, u.id AS user_id, u.client_code FROM properties p JOIN users u ON u.id = p.user_id WHERE u.id = ? ORDER BY p.created_at LIMIT 1")
        .bind(str(form.get("user_id")))
        .first<{ id: string; access_notes: string | null; user_id: string; client_code: string | null }>();
  if (!prop) return redirectTo("/admin/jobs/new?error=" + encodeURIComponent("Choose a client's property."));

  const seq = await nextJobSeq(prop.user_id);
  const id = ulid();
  await d.batch([
    d
      .prepare(
        `INSERT INTO jobs (id, user_id, property_id, job_seq, name, status, draft_step, created_by, client_note, access_override)
         VALUES (?, ?, ?, ?, ?, 'Draft', 3, ?, ?, ?)`,
      )
      .bind(id, prop.user_id, prop.id, seq, jobName(prop.client_code, seq), user.id, str(form.get("note")) || null, prop.access_notes),
    d
      .prepare("INSERT INTO job_events (id, job_id, from_status, to_status, by_user_id, note) VALUES (?, ?, NULL, 'Draft', ?, 'Created by the office')")
      .bind(ulid(), id, user.id),
    await auditStmt(user, "job", id, "create:office"),
    ...(str(form.get("todo_id"))
      ? [d.prepare("UPDATE todo_items SET job_id = ?, updated_at = unixepoch() WHERE id = ? AND user_id = ?").bind(id, str(form.get("todo_id")), prop.user_id)]
      : []),
  ]);
  return redirectTo(`/admin/jobs/${id}?ok=` + encodeURIComponent("Job created. Add the lines and send the proposal."));
}

import { currentUser } from "@/lib/auth";
import { auditStmt } from "@/lib/audit";
import { db, ulid } from "@/lib/db";
import { redirectTo } from "@/lib/http";
import { jobName, nextJobSeq } from "@/lib/jobs";

export const dynamic = "force-dynamic";

/**
 * C11-01: "New job" creates a draft and its name (J-03) straight away, then
 * opens step 1. The client never types a name; the type suffix is added once
 * a type is chosen.
 */
export async function POST() {
  const user = await currentUser();
  if (!user) return redirectTo("/login");

  const d = await db();
  const home = await d
    .prepare("SELECT id, access_notes FROM properties WHERE user_id = ? ORDER BY created_at LIMIT 1")
    .bind(user.id)
    .first<{ id: string; access_notes: string | null }>();

  const seq = await nextJobSeq(user.id);
  const id = ulid();
  await d.batch([
    d
      .prepare(
        `INSERT INTO jobs (id, user_id, property_id, job_seq, name, status, draft_step, created_by, access_override, client_home)
         VALUES (?, ?, ?, ?, ?, 'Draft', 1, ?, ?, 1)`,
      )
      .bind(id, user.id, home?.id ?? null, seq, jobName(user.client_code, seq), user.id, home?.access_notes ?? null),
    d
      .prepare("INSERT INTO job_events (id, job_id, from_status, to_status, by_user_id, note) VALUES (?, ?, NULL, 'Draft', ?, 'Draft started')")
      .bind(ulid(), id, user.id),
    await auditStmt(user, "job", id, "create:draft"),
  ]);
  return redirectTo(`/jobs/${id}/edit?step=1`);
}

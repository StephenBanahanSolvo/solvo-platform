import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { auditStmt } from "@/lib/audit";
import { isStaff } from "@/lib/authz";
import { db, ulid } from "@/lib/db";
import { redirectTo, str } from "@/lib/http";
import { jobName, nextJobSeq } from "@/lib/jobs";
import { getService } from "@/lib/services";

export const dynamic = "force-dynamic";

/**
 * C22-02: "Request this service" starts a normal job request (C15) with the
 * service named and remembered on the job (jobs.service_id), so the office's
 * proposal starts from the service price (A2-15). The service is the job's
 * kind of work and names it (C22-06).
 */
export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return redirectTo("/signup");
  if (isStaff(user)) return redirectTo("/services");
  const form = await req.formData();
  const s = await getService(str(form.get("service_id")));
  if (!s || !s.active) return redirectTo(`/services?error=${encodeURIComponent("That service is no longer offered.")}`);
  const d = await db();
  const home = await d.prepare("SELECT id FROM properties WHERE user_id = ? ORDER BY created_at LIMIT 1").bind(user.id).first<{ id: string }>();
  const seq = await nextJobSeq(user.id);
  const id = ulid();
  await d.batch([
    d
      .prepare(
        `INSERT INTO jobs (id, user_id, property_id, job_seq, name, status, draft_step, created_by, client_note, client_home, service_id)
         VALUES (?, ?, ?, ?, ?, 'Draft', 1, ?, ?, 1, ?)`,
      )
      .bind(id, user.id, home?.id ?? null, seq, jobName(user.client_code, seq, s.title), user.id, `Service: ${s.title}\n\n`, s.id),
    d.prepare("INSERT INTO job_events (id, job_id, from_status, to_status, by_user_id, note) VALUES (?, ?, NULL, 'Draft', ?, ?)").bind(ulid(), id, user.id, `Started from the service "${s.title}"`),
    await auditStmt(user, "job", id, "create:service", { service: s.id }),
  ]);
  return redirectTo(`/jobs/${id}/edit?step=1`);
}

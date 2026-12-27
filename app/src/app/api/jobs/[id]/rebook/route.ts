import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { auditStmt } from "@/lib/audit";
import { db, ulid } from "@/lib/db";
import { redirectTo } from "@/lib/http";
import { jobName, nextJobSeq } from "@/lib/jobs";
import type { JobRow } from "@/lib/jobview";

export const dynamic = "force-dynamic";

/** C14-07: "Rebook" copies a job into a new draft — types, description, property, access. */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");
  const { id } = await params;
  const d = await db();
  const src = await d.prepare("SELECT * FROM jobs WHERE id = ? AND user_id = ?").bind(id, user.id).first<JobRow>();
  if (!src) return redirectTo("/jobs");

  const seq = await nextJobSeq(user.id);
  const newId = ulid();
  const { results: types } = await d
    .prepare("SELECT type_key, sort_order FROM job_types_chosen WHERE job_id = ? ORDER BY sort_order")
    .bind(id)
    .all<{ type_key: string; sort_order: number }>();

  await d.batch([
    d
      .prepare(
        `INSERT INTO jobs (id, user_id, property_id, job_seq, name, type, status, draft_step, created_by,
                           client_note, access_override, client_home)
         VALUES (?, ?, ?, ?, ?, ?, 'Draft', 1, ?, ?, ?, ?)`,
      )
      .bind(newId, user.id, src.property_id, seq, jobName(user.client_code, seq, src.type), src.type, user.id,
        src.client_note, src.access_override, src.client_home),
    ...(types ?? []).map((t) =>
      d.prepare("INSERT INTO job_types_chosen (job_id, type_key, sort_order) VALUES (?, ?, ?)").bind(newId, t.type_key, t.sort_order),
    ),
    d
      .prepare("INSERT INTO job_events (id, job_id, from_status, to_status, by_user_id, note) VALUES (?, ?, NULL, 'Draft', ?, ?)")
      .bind(ulid(), newId, user.id, `Rebooked from ${src.name}`),
    await auditStmt(user, "job", newId, "create:rebook", { from: id }),
  ]);
  return redirectTo(`/jobs/${newId}/edit?step=1`);
}

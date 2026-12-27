import { NextRequest } from "next/server";
import { db, ulid } from "@/lib/db";
import { redirectTo, str } from "@/lib/http";
import { notify } from "@/lib/notify";
import { staffJob } from "@/lib/workjob";

export const dynamic = "force-dynamic";

/** A6-17: a note for the office after completing — never shown to the client. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await staffJob(id);
  if (!ctx) return redirectTo("/work");
  const { user, job } = ctx;
  const body = str((await req.formData()).get("body")).trim().slice(0, 3000);
  if (!body) return redirectTo(`/work/${id}?error=${encodeURIComponent("Write the note first.")}`);
  const d = await db();
  await d
    .prepare("INSERT INTO job_messages (id, job_id, author_id, author_name, kind, visibility, body) VALUES (?, ?, ?, ?, 'note', 'internal', ?)")
    .bind(ulid(), id, user.id, user.name ?? "Technician", `Notes for the office: ${body}`)
    .run();
  await notify({ kind: "office" }, {
    kind: "completed",
    title: `Note for the office — ${job.name}`,
    body: `${user.name ?? "A technician"}: ${body}`,
    link: `/admin/jobs/${id}`,
    jobId: id,
  });
  return redirectTo(`/work/${id}?ok=${encodeURIComponent("Sent to the office.")}`);
}

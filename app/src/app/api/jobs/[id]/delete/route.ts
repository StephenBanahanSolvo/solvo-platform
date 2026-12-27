import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { auditStmt } from "@/lib/audit";
import { db, env } from "@/lib/db";
import { redirectTo } from "@/lib/http";

export const dynamic = "force-dynamic";

/**
 * C18-03, C15-05: delete a draft, after confirmation. Only drafts; the job
 * number is not reused because numbers come from the per-client counter.
 * The draft's files are removed from storage too.
 */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");
  const { id } = await params;
  const d = await db();
  const job = await d
    .prepare("SELECT id, name FROM jobs WHERE id = ? AND user_id = ? AND status = 'Draft'")
    .bind(id, user.id)
    .first<{ id: string; name: string }>();
  if (!job) return redirectTo("/jobs/drafts");

  const { results: files } = await d
    .prepare("SELECT r2_key FROM media WHERE job_id = ?")
    .bind(id)
    .all<{ r2_key: string }>();
  const e = await env();
  for (const f of files ?? []) {
    try {
      await e.MEDIA.delete(f.r2_key);
    } catch {
      // Already gone is fine.
    }
  }
  await d.batch([
    d.prepare("DELETE FROM jobs WHERE id = ? AND status = 'Draft'").bind(id),
    await auditStmt(user, "job", id, "delete:draft", { name: job.name, files: files?.length ?? 0 }),
  ]);
  return redirectTo("/jobs/drafts?deleted=" + encodeURIComponent(job.name));
}

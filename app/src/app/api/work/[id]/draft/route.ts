import { NextRequest } from "next/server";
import { db, now } from "@/lib/db";
import { redirectTo, str } from "@/lib/http";
import { staffJob } from "@/lib/workjob";

export const dynamic = "force-dynamic";

/**
 * A6-22: "Save draft" on the Complete the job form. Keeps the report for the
 * client and the notes for the office on the job without completing it, so
 * they can be added to through the day or across visits. Nothing is sent to
 * the client or the office; "Complete and send for review" still does that.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await staffJob(id);
  if (!ctx) return redirectTo("/work");
  const { job } = ctx;
  if (job.status !== "In progress") {
    return redirectTo(`/work/${id}?error=${encodeURIComponent("A draft can only be saved while the job is in progress.")}`);
  }
  const form = await req.formData();
  const report = str(form.get("report")).trim().slice(0, 10000) || null;
  const officeNote = str(form.get("office_note")).trim().slice(0, 3000) || null;
  const t = now();
  const d = await db();
  await d
    .prepare("UPDATE jobs SET report_draft = ?, office_note_draft = ?, draft_saved_at = ?, updated_at = ? WHERE id = ? AND status = 'In progress'")
    .bind(report, officeNote, t, t, id)
    .run();
  return redirectTo(`/work/${id}?draft=1#complete`);
}

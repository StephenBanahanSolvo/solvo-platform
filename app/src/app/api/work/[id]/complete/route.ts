import { billedQuarters, billingGraceMinutes } from "@/lib/billing-time";
import { NextRequest } from "next/server";
import { db, now, ulid } from "@/lib/db";
import { redirectTo, str } from "@/lib/http";
import { transition, TransitionError } from "@/lib/jobs";
import { notify } from "@/lib/notify";
import { staffJob } from "@/lib/workjob";

export const dynamic = "force-dynamic";

/**
 * A6-08/A6-09: "Complete job" — the total time spent (from the timer,
 * editable), an optional report for the client and optional notes for the
 * office (A6-17) — then Under review. No hours per line: the total is split
 * across the hourly lines in proportion to their proposed hours, and the
 * office can change any line at review. Nothing reaches the client until the
 * office releases it (BR-44).
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await staffJob(id);
  if (!ctx) return redirectTo("/work");
  const { user, job, actor } = ctx;
  const go = (k: "ok" | "error", m: string) => redirectTo(`/work/${id}?${k}=${encodeURIComponent(m)}#complete`);
  if (job.status !== "In progress") return go("error", "Only a job in progress can be completed.");
  const form = await req.formData();
  const d = await db();
  const t = now();

  const minutes = Number(str(form.get("minutes")));
  if (!Number.isFinite(minutes) || minutes < 0 || minutes > 7 * 24 * 60) return go("error", "Give the time spent in minutes.");
  // A6-08: the report is recommended, not required.
  const report = str(form.get("report")).trim().slice(0, 10000) || null;
  const officeNote = str(form.get("office_note")).trim().slice(0, 3000);

  const { results: lines } = await d
    .prepare("SELECT id, mode, hours, type_key FROM job_lines WHERE job_id = ? AND pending = 0")
    .bind(id)
    .all<{ id: string; mode: string; hours: number | null; type_key: string }>();
  const hourly = (lines ?? []).filter((l) => l.mode === "hours" && l.type_key !== "callout");
  const stmts: D1PreparedStatement[] = [];
  // BR-46: billed time is rounded up to the next quarter hour (after the grace), then shared out in whole quarters.
  const quarters = billedQuarters(minutes, await billingGraceMinutes());
  const planned = hourly.reduce((a, l) => a + (l.hours ?? 0), 0);
  // In proportion to the proposal's hours; evenly when none were given.
  const exact = hourly.map((l) => quarters * (planned > 0 ? (l.hours ?? 0) / planned : 1 / hourly.length));
  const given = exact.map(Math.floor);
  let left = quarters - given.reduce((a, q) => a + q, 0);
  for (const i of exact.map((q, i) => i).sort((a, b) => (exact[b] - given[b]) - (exact[a] - given[a]))) {
    if (left <= 0) break;
    given[i] += 1;
    left -= 1;
  }
  hourly.forEach((l, i) => {
    stmts.push(d.prepare("UPDATE job_lines SET actual_hours = ?, updated_at = ? WHERE id = ? AND job_id = ?").bind(given[i] / 4, t, l.id, id));
  });
  if (officeNote) {
    // A6-17: notes for the office only, never the client.
    stmts.push(
      d
        .prepare("INSERT INTO job_messages (id, job_id, author_id, author_name, kind, visibility, body) VALUES (?, ?, ?, ?, 'note', 'internal', ?)")
        .bind(ulid(), id, user.id, user.name ?? "Technician", `Notes for the office: ${officeNote}`),
    );
  }
  if (stmts.length) await d.batch(stmts);

  try {
    await transition({
      jobId: id,
      from: "In progress",
      to: "Under review",
      by: actor,
      user,
      set: { timer_seconds: Math.round(minutes * 60), timer_started_at: null, finished_at: t, report_text: report, report_draft: null, office_note_draft: null, draft_saved_at: null },
      note: `Completed on site, ${Math.round(minutes)} minutes`,
    });
  } catch (e) {
    if (e instanceof TransitionError) return go("error", e.message);
    throw e;
  }
  await notify({ kind: "office" }, {
    kind: "completed",
    title: `Completed, to review — ${job.name}`,
    body: `${user.name ?? "A technician"} has completed ${job.name}. Check the report and the bill, then release them to the client.${officeNote ? `\n\nNotes for the office: ${officeNote}` : ""}${report ? "" : "\n\nNo report was written for the client."}`,
    link: `/admin/jobs/${id}`,
    jobId: id,
  });
  return redirectTo(`/work/${id}?sent=1`);
}

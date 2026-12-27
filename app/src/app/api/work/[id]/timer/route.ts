import { NextRequest } from "next/server";
import { db, now } from "@/lib/db";
import { redirectTo, str } from "@/lib/http";
import { transition, TransitionError } from "@/lib/jobs";
import { notify } from "@/lib/notify";
import { staffJob } from "@/lib/workjob";

export const dynamic = "force-dynamic";

/** A6-01: Start job (→ In progress, timer running), Pause, Resume. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await staffJob(id);
  if (!ctx) return redirectTo("/work");
  const { user, job, actor } = ctx;
  const go = (k: "ok" | "error", m: string) => redirectTo(`/work/${id}?${k}=${encodeURIComponent(m)}`);
  const action = str((await req.formData()).get("action"));
  const t = now();
  const d = await db();

  if (action === "start") {
    try {
      await transition({ jobId: id, from: "Confirmed", to: "In progress", by: actor, user, set: { started_at: t, timer_started_at: t }, note: "Work started" });
    } catch (e) {
      if (e instanceof TransitionError) return go("error", e.message);
      throw e;
    }
    await notify({ kind: "client", userId: job.user_id }, { kind: "started", title: `Work has started — ${job.name}`, body: `${user.name ?? "Your technician"} has started on ${job.name}.`, link: `/jobs/${id}`, jobId: id, email: false });
    return go("ok", "Started. The timer is running.");
  }
  if (job.status !== "In progress") return go("error", "The job is not in progress.");
  if (action === "pause" && job.timer_started_at) {
    await d.prepare("UPDATE jobs SET timer_seconds = timer_seconds + (? - timer_started_at), timer_started_at = NULL, updated_at = ? WHERE id = ? AND timer_started_at IS NOT NULL").bind(t, t, id).run();
    return go("ok", "Timer paused.");
  }
  if (action === "resume" && !job.timer_started_at) {
    await d.prepare("UPDATE jobs SET timer_started_at = ?, updated_at = ? WHERE id = ? AND timer_started_at IS NULL").bind(t, t, id).run();
    return go("ok", "Timer running again.");
  }
  return go("error", "Nothing to do.");
}

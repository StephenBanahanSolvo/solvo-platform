import { NextRequest } from "next/server";
import { isOffice } from "@/lib/authz";
import { db, now, env } from "@/lib/db";
import { transition, TransitionError, type Status, CANCEL_REASONS, cancelSet } from "@/lib/jobs";
import { notify } from "@/lib/notify";
import { currentUser } from "@/lib/auth";
import { formError, redirectTo, str } from "@/lib/http";
import { sendInvite, sendPlain } from "@/lib/email";
import { formatDateLong } from "@/lib/availability";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const admin = await currentUser();
  if (!admin) return redirectTo("/login");
  if (!isOffice(admin)) return redirectTo("/dashboard?denied=1");

  const form = await req.formData();
  const jobId = str(form.get("job_id"));

  const d = await db();
  const job = await d
    .prepare(
      `SELECT j.*, u.email, u.name AS client_name
         FROM jobs j JOIN users u ON u.id = j.user_id WHERE j.id = ?`,
    )
    .bind(jobId)
    .first<{
      id: string;
      name: string;
      status: string;
      requested_start: number | null;
      confirmed_start: number | null;
      duration_min: number | null;
      email: string;
      client_name: string | null;
    }>();

  if (!job) return formError("/admin", "That job no longer exists.");

  const wasConfirmed = job.status === "Confirmed" || job.status === "In progress";

  try {
    await transition({
      jobId,
      from: job.status as Status,
      to: "Cancelled",
      by: "office",
      user: admin,
      set: cancelSet(CANCEL_REASONS.beforeWork, "office", admin.id),
      note: "Cancelled by Solvo",
    });
  } catch (err) {
    if (err instanceof TransitionError) return formError("/admin", err.message);
    throw err;
  }

  await notify({ kind: "technicians", jobId }, {
    kind: "cancelled",
    title: `Cancelled — ${job.name}`,
    body: `${job.name} has been cancelled by the office. You do not need to go.`,
    link: "/work",
    jobId,
  });

  const e = await env();
  const start = job.confirmed_start ?? job.requested_start;

  if (wasConfirmed && start) {
    // A confirmed visit is already in the client's calendar: it must be
    // withdrawn with a CANCEL carrying the same UID, or it sits there forever.
    await sendInvite({
      to: job.email,
      attendees: [{ email: job.email, name: job.client_name ?? undefined }],
      subject: `Your Solvo visit on ${formatDateLong(start)} has been cancelled`,
      method: "CANCEL",
      uid: `job-${jobId}@solvohome.com`,
      sequence: 1,
      summary: `Solvo visit — ${job.name}`,
      dtstart: new Date(start * 1000),
      dtend: new Date((start + (job.duration_min ?? 60) * 60) * 1000),
      template: "job-cancelled",
      relatedId: jobId,
      text: `Hello${job.client_name ? " " + job.client_name.split(" ")[0] : ""},

Your visit on ${formatDateLong(start)} has been cancelled and removed from your calendar.

Please book another time when it suits you: ${e.SITE_URL}/jobs/new

Solvo Home Services`,
    });
  } else {
    await sendPlain({
      to: job.email,
      subject: `About your requested visit`,
      template: "job-declined",
      relatedId: jobId,
      text: `Hello${job.client_name ? " " + job.client_name.split(" ")[0] : ""},

We are not able to make the time you asked for${start ? ` (${formatDateLong(start)})` : ""}.

Please choose another: ${e.SITE_URL}/jobs/new

Solvo Home Services`,
    });
  }

  return redirectTo("/admin?ok=" + encodeURIComponent("Visit cancelled and the client told."));
}

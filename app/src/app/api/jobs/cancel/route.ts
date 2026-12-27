import { NextRequest } from "next/server";
import { db, now } from "@/lib/db";
import { transition, TransitionError, type Status, CANCEL_REASONS, cancelSet } from "@/lib/jobs";
import { applyCharge, previewCancel } from "@/lib/charges";
import { loadJob } from "@/lib/jobview";
import { currentUser } from "@/lib/auth";
import { redirectTo, str } from "@/lib/http";
import { sendInvite } from "@/lib/email";
import { notify } from "@/lib/notify";
import { formatDateLong } from "@/lib/availability";

export const dynamic = "force-dynamic";

/** A client cancelling their own visit. Frees the slot immediately, because
 *  availability is derived from job status rather than stored. */
export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");

  const form = await req.formData();
  const jobId = str(form.get("job_id"));

  const d = await db();
  const job = await d
    .prepare("SELECT * FROM jobs WHERE id = ? AND user_id = ?")
    .bind(jobId, user.id)
    .first<{
      id: string;
      name: string;
      status: string;
      requested_start: number | null;
      confirmed_start: number | null;
      duration_min: number | null;
      moved_at: number | null;
    }>();

  if (!job) return redirectTo("/dashboard");
  if (!["Requested", "Proposed", "Confirmed"].includes(job.status))
    return redirectTo("/dashboard");

  const wasConfirmed = job.status === "Confirmed";
  const start = job.confirmed_start ?? job.requested_start;
  // BR-25..BR-28: worked out BEFORE the status changes, from the booking as it stood.
  const full = await loadJob(jobId, { forClient: false });
  // C14-13, BR-47: a booking moved by another job's extension cancels free.
  const moved = wasConfirmed && !!job.moved_at;
  const charge = full && !moved
    ? await previewCancel({ start: job.confirmed_start, is_emergency: full.job.is_emergency, status: job.status, user_id: user.id }, full.estimate)
    : null;

  try {
    await transition({
      jobId,
      from: job.status as Status,
      to: "Cancelled",
      by: "client",
      user,
      set: cancelSet(moved ? CANCEL_REASONS.extension : CANCEL_REASONS.beforeWork, "client", user.id),
      note: moved ? "Cancelled by the client after an extension moved the booking (BR-47)" : "Cancelled by the client",
    });
  } catch (err) {
    if (err instanceof TransitionError) return redirectTo("/dashboard");
    throw err;
  }

  if (charge) {
    await applyCharge({ client: { id: user.id, is_member: user.is_member }, jobId, jobName: job.name, kind: charge.kind, amount: charge.amount, by: user });
  }

  // Withdraw the calendar event if one was ever issued.
  if (wasConfirmed && start) {
    await sendInvite({
      to: user.email,
      attendees: [{ email: user.email, name: user.name ?? undefined }],
      subject: `Your Solvo visit on ${formatDateLong(start)} has been cancelled`,
      method: "CANCEL",
      uid: `job-${jobId}@solvohome.com`,
      sequence: 1,
      summary: `Solvo visit — ${job.name}`,
      dtstart: new Date(start * 1000),
      dtend: new Date((start + (job.duration_min ?? 60) * 60) * 1000),
      template: "job-cancelled-by-client",
      relatedId: jobId,
      text: `Your visit on ${formatDateLong(start)} has been cancelled, as you asked.

Book another time whenever it suits you.

Solvo Home Services`,
    });
  }

  await notify({ kind: "technicians", jobId }, {
    kind: "cancelled",
    title: `Cancelled — ${job.name}`,
    body: `${job.name}${start ? ` (${formatDateLong(start)})` : ""} has been cancelled by the client. You do not need to go.`,
    link: "/work",
    jobId,
  });

  // Through notify(), not straight to admin_email: the office gets the in-app
  // row too, and test accounts never reach the real inbox.
  if (start) {
    await notify({ kind: "office" }, {
      kind: "client_cancelled",
      title: `Client cancelled — ${job.name}`,
      body: `${user.name ?? user.email} cancelled ${job.name} (was ${formatDateLong(start)}).${charge ? ` A ${charge.free ? "free late cancellation was used" : "late-cancellation charge applies"}.` : ""}`,
      link: `/admin/jobs/${jobId}`,
      jobId,
    });
  }

  return redirectTo("/dashboard?cancelled=1");
}

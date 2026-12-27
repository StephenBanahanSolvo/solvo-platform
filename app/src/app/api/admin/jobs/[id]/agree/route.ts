import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { formatDateLong } from "@/lib/availability";
import { isOffice } from "@/lib/authz";
import { db, now } from "@/lib/db";
import { sendInvite } from "@/lib/email";
import { redirectTo } from "@/lib/http";
import { transition, TransitionError } from "@/lib/jobs";
import type { JobRow } from "@/lib/jobview";
import { notify } from "@/lib/notify";
import { inviteVisits } from "@/lib/visits";

export const dynamic = "force-dynamic";

/**
 * A4-18, A2-28, BR-38, BR-59: on a proposal for any client the office marks
 * the estimate as agreed by phone or in person. The job is booked as if the
 * client had approved it; the job history says who marked it. An office-run
 * account is sent nothing (BR-59); any other client is told and sent the
 * calendar invitations, as when visits are booked as agreed (A2-26). It does
 * not accept the terms for the client (C14-18).
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");
  if (!isOffice(user)) return redirectTo("/dashboard?denied=1");
  const { id } = await params;
  const back = (msg: string, ok = false) => redirectTo(`/admin/jobs/${id}?${ok ? "ok" : "error"}=${encodeURIComponent(msg)}`);
  const d = await db();
  const job = await d.prepare("SELECT * FROM jobs WHERE id = ?").bind(id).first<JobRow>();
  if (!job) return redirectTo("/admin/jobs");
  const client = await d
    .prepare("SELECT id, email, name, office_run FROM users WHERE id = ?")
    .bind(job.user_id)
    .first<{ id: string; email: string | null; name: string | null; office_run: number }>();
  if (!client) return back("This job has no client.");
  const officeRun = !!client.office_run;
  if (!officeRun) {
    const form = await req.formData();
    if (form.get("confirm") !== "1") return back("Tick the box to confirm the client agreed the estimate and the time.");
  }
  if (job.status !== "Proposed") return back("There is no proposal waiting on this job.");
  if (!job.proposed_start) return back("The proposal has no date yet.");
  const who = user.name ?? user.email;
  try {
    await transition({
      jobId: id,
      from: "Proposed",
      to: "Confirmed",
      by: "office",
      user,
      agreedForClient: true,
      set: { confirmed_start: job.proposed_start, confirmed_at: now(), changes_requested_at: null },
      note: `Estimate agreed with the client by phone or in person, recorded by ${who}`,
    });
  } catch (e) {
    if (e instanceof TransitionError) return back(e.message);
    throw e;
  }
  const start = job.proposed_start;
  if (!officeRun && client.email) {
    const t = now();
    await sendInvite({
      to: client.email,
      attendees: [{ email: client.email, name: client.name ?? undefined }],
      subject: `Booked — ${job.name}, ${formatDateLong(start)}`,
      method: "REQUEST",
      uid: `job-${id}@solvohome.com`,
      sequence: Math.floor(t / 60),
      summary: `Solvo — ${job.name}`,
      description: `Reference: ${job.name}`,
      dtstart: new Date(start * 1000),
      dtend: new Date((start + (job.duration_min ?? 60) * 60) * 1000),
      template: "job-confirmed",
      relatedId: id,
      text: `Your job is booked, as you agreed with us.\n\n  Reference: ${job.name}\n  When:      ${formatDateLong(start)}\n  Expected:  about ${job.duration_min ?? 60} minutes\n\nA calendar invitation is attached.\n\nSolvo Home Services`,
    });
    // A2-22: every later visit in the proposal gets its own invitation.
    await inviteVisits(id, job.name, { email: client.email, name: client.name }, "booked");
    await notify({ kind: "client", userId: client.id }, {
      kind: "booked",
      title: `Booked — ${job.name}`,
      body: `${job.name} is booked for ${formatDateLong(start)}, as you agreed with Solvo. The calendar invitation is in your email.`,
      link: `/jobs/${id}`,
      jobId: id,
      email: false,
    });
  }
  await notify({ kind: "technicians", jobId: id }, {
    kind: "confirmed",
    title: `Confirmed — ${job.name}`,
    body: `${job.name} is confirmed for ${formatDateLong(job.proposed_start)}.`,
    link: `/work/${id}`,
    jobId: id,
  });
  return back(
    `Booked for ${formatDateLong(start)}, as agreed with the client.${officeRun ? "" : " They have been sent the booking and the calendar invitation."}`,
    true,
  );
}

import { acceptTerms } from "@/lib/terms-accept";
import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { formatDateLong } from "@/lib/availability";
import { db, now, ulid } from "@/lib/db";
import { sendInvite } from "@/lib/email";
import { redirectTo, str } from "@/lib/http";
import { transition, TransitionError, CANCEL_REASONS, cancelSet } from "@/lib/jobs";
import type { JobRow } from "@/lib/jobview";
import { notify } from "@/lib/notify";
import { inviteVisits } from "@/lib/visits";

export const dynamic = "force-dynamic";

/**
 * C14-02: the client answers a proposal — Accept (→ Confirmed, the booking is
 * locked into both calendars), Request changes (stays Proposed, back on the
 * office's list with the note, A3-03), or Decline (→ Cancelled, reason "Proposal declined", hold released; J-07).
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");
  const { id } = await params;
  const back = (q: string) => redirectTo(`/jobs/${id}?${q}`);
  const d = await db();
  const job = await d.prepare("SELECT * FROM jobs WHERE id = ? AND user_id = ?").bind(id, user.id).first<JobRow>();
  if (!job) return redirectTo("/jobs");
  if (job.status !== "Proposed") return back("error=" + encodeURIComponent("This proposal has already been answered."));
  const t = now();
  if (job.response_deadline && job.response_deadline <= t)
    return back("error=" + encodeURIComponent("The time to answer has passed, so the slot was released. Please ask again."));

  const form = await req.formData();
  const answer = str(form.get("answer"));

  try {
    if (answer === "accept") {
      // C14-18: approving a proposal accepts the current terms.
      await acceptTerms(user, "proposal");
      await transition({
        jobId: id,
        from: "Proposed",
        to: "Confirmed",
        by: "client",
        user,
        set: { confirmed_start: job.proposed_start, confirmed_at: t, changes_requested_at: null },
        note: "Accepted by the client",
      });
      const start = job.proposed_start!;
      await sendInvite({
        to: user.email,
        attendees: [{ email: user.email, name: user.name ?? undefined }],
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
        text: `Your job is booked.\n\n  Reference: ${job.name}\n  When:      ${formatDateLong(start)}\n  Expected:  about ${job.duration_min ?? 60} minutes\n\nA calendar invitation is attached.\n\nSolvo Home Services`,
      });
      // A2-22: every later visit approved with the proposal gets its own invitation.
      await inviteVisits(id, job.name, user, "booked");
      await notify({ kind: "client", userId: user.id }, {
        kind: "booked",
        title: `Booked — ${job.name}`,
        body: `${job.name} is booked for ${formatDateLong(start)}. The calendar invitation is in your email.`,
        link: `/jobs/${id}`,
        jobId: id,
        email: false,
      });
      await notify({ kind: "office" }, {
        kind: "accepted",
        title: `Proposal accepted — ${job.name}`,
        body: `${user.name ?? user.email} accepted ${job.name} for ${formatDateLong(start)}.`,
        link: `/admin/jobs/${id}`,
        jobId: id,
      });
      await notify({ kind: "technicians", jobId: id }, {
        kind: "confirmed",
        title: `Confirmed — ${job.name}`,
        body: `${job.name} is confirmed for ${formatDateLong(start)}.`,
        link: `/work/${id}`,
        jobId: id,
      });
      return back("ok=" + encodeURIComponent("Booked. A calendar invitation is on its way to you."));
    }

    if (answer === "decline") {
      await transition({
        jobId: id,
        from: "Proposed",
        to: "Cancelled",
        by: "client",
        user,
        set: { declined_at: t, ...cancelSet(CANCEL_REASONS.declined, "client", user.id) },
        note: "Declined by the client",
      });
      // A rescheduled job was already in the client's calendar: withdraw it.
      if (job.confirmed_at && job.confirmed_start) {
        await sendInvite({
          to: user.email,
          attendees: [{ email: user.email, name: user.name ?? undefined }],
          subject: `Cancelled — ${job.name}`,
          method: "CANCEL",
          uid: `job-${id}@solvohome.com`,
          sequence: Math.floor(t / 60),
          summary: `Solvo — ${job.name}`,
          dtstart: new Date(job.confirmed_start * 1000),
          dtend: new Date((job.confirmed_start + (job.duration_min ?? 60) * 60) * 1000),
          template: "job-cancelled-by-client",
          relatedId: id,
          text: `${job.name} has been cancelled, as you asked.\n\nSolvo Home Services`,
        });
      }
      await notify({ kind: "technicians", jobId: id }, { kind: "cancelled", title: `Declined — ${job.name}`, body: `The client declined ${job.name}. You do not need to go.`, link: "/work", jobId: id });
      await notify({ kind: "office" }, {
        kind: "declined",
        title: `Proposal declined — ${job.name}`,
        body: `${user.name ?? user.email} declined the proposal for ${job.name}.`,
        link: `/admin/jobs/${id}`,
        jobId: id,
      });
      return back("ok=" + encodeURIComponent("Declined. The time has been released."));
    }

    if (answer === "changes") {
      const note = str(form.get("note")).slice(0, 3000);
      if (!note) return back("error=" + encodeURIComponent("Say what you would like changed."));
      await d.batch([
        d.prepare("UPDATE jobs SET changes_requested_at = ?, updated_at = ? WHERE id = ? AND status = 'Proposed'").bind(t, t, id),
        d
          .prepare("INSERT INTO job_messages (id, job_id, author_id, author_name, kind, visibility, body) VALUES (?, ?, ?, ?, 'change_request', 'client', ?)")
          .bind(ulid(), id, user.id, user.name ?? user.email, note),
      ]);
      await notify({ kind: "office" }, {
        kind: "changes",
        title: `Changes requested — ${job.name}`,
        body: `${user.name ?? user.email} asked for changes to the proposal:\n\n${note}`,
        link: `/admin/jobs/${id}`,
        jobId: id,
      });
      return back("ok=" + encodeURIComponent("Sent. Solvo will reply with a revised proposal."));
    }
  } catch (err) {
    if (err instanceof TransitionError) return back("error=" + encodeURIComponent(err.message));
    throw err;
  }
  return back("");
}

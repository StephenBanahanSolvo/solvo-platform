import { NextRequest } from "next/server";
import { acceptTerms } from "@/lib/terms-accept";
import { currentUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { formatDateLong } from "@/lib/availability";
import { db, now, ulid } from "@/lib/db";
import { redirectTo, str } from "@/lib/http";
import type { JobRow } from "@/lib/jobview";
import { notify } from "@/lib/notify";
import { bookPendingSet, dropPendingSet } from "@/lib/visits";

export const dynamic = "force-dynamic";

/**
 * C14-20: the client answers more visits proposed on a booked job (A2-23).
 * Approve books them (and any extra work joins the estimate); Decline removes
 * them and the job carries on with the visits already agreed; Request changes
 * sends a note to the office, who can send the visits again.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");
  const { id } = await params;
  const back = (q: string) => redirectTo(`/jobs/${id}?${q}`);
  const d = await db();
  const job = await d.prepare("SELECT * FROM jobs WHERE id = ? AND user_id = ?").bind(id, user.id).first<JobRow>();
  if (!job) return redirectTo("/jobs");
  const t = now();
  if (!job.visits_proposed_at || !["Confirmed", "In progress"].includes(job.status))
    return back("error=" + encodeURIComponent("These visits have already been answered."));
  if (job.visits_deadline && job.visits_deadline <= t)
    return back("error=" + encodeURIComponent("The time to answer has passed, so the proposed visit times were released."));
  const { results: pending } = await d
    .prepare("SELECT id, start, replaces FROM job_visits WHERE job_id = ? AND status = 'proposed' ORDER BY start")
    .bind(id)
    .all<{ id: string; start: number; replaces: string | null }>();
  const visits = pending ?? [];
  const form = await req.formData();
  const answer = str(form.get("answer"));
  const who = user.name ?? user.email;
  const list = visits.map((v) => formatDateLong(v.start)).join(", ");

  if (answer === "accept") {
    // C14-18: approving accepts the current terms, as on a proposal.
    await acceptTerms(user, "visits");
    const booked = await bookPendingSet(job, user, user, (l) => `Visit times approved by the client: ${l}`);
    if (!booked) return back("error=" + encodeURIComponent("These visits have just changed. Please look again."));
    await audit(user, "job", id, "visits:approved", { visits: visits.map((v) => v.id) });
    await notify({ kind: "office" }, { kind: "accepted", title: `Visits approved — ${job.name}`, body: `${who} approved the proposed visit times: ${list}.`, link: `/admin/jobs/${id}#visits`, jobId: id });
    await notify({ kind: "technicians", jobId: id }, { kind: "confirmed", title: `Visits booked — ${job.name}`, body: `${job.name} now has visits booked on ${list}.`, link: `/work/${id}`, jobId: id });
    return back("ok=" + encodeURIComponent("Booked. Calendar invitations for the new times are on their way to you."));
  }
  if (answer === "decline") {
    await dropPendingSet(id);
    await audit(user, "job", id, "visits:declined", {});
    await notify({ kind: "office" }, { kind: "declined", title: `More visits declined — ${job.name}`, body: `${who} declined the extra visits (${list}). The visits already agreed stand.`, link: `/admin/jobs/${id}#visits`, jobId: id });
    return back("ok=" + encodeURIComponent("Declined. Your booked visits stay as they are."));
  }
  if (answer === "changes") {
    const note = str(form.get("note")).slice(0, 3000);
    if (!note) return back("error=" + encodeURIComponent("Say what you would like changed."));
    await d.batch([
      d.prepare("UPDATE jobs SET visits_changes_note = ?, visits_changes_at = ?, updated_at = ? WHERE id = ?").bind(note, t, t, id),
      d
        .prepare("INSERT INTO job_messages (id, job_id, author_id, author_name, kind, visibility, body) VALUES (?, ?, ?, ?, 'change_request', 'client', ?)")
        .bind(ulid(), id, user.id, who, `About the extra visits: ${note}`),
    ]);
    await notify({ kind: "office" }, { kind: "changes", title: `Changes requested to more visits — ${job.name}`, body: `${who} asked for changes to the extra visits:\n\n${note}`, link: `/admin/jobs/${id}?open=visits#visits`, jobId: id });
    return back("ok=" + encodeURIComponent("Sent. Solvo will reply with new times."));
  }
  return back("");
}

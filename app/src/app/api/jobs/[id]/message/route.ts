import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { db, ulid } from "@/lib/db";
import { redirectTo, str } from "@/lib/http";
import { notify } from "@/lib/notify";
import { applyCharge, chargeRules, isLate } from "@/lib/charges";
import { loadJob } from "@/lib/jobview";
import { rescheduleRequestsLeft, RESCHEDULE_USED_UP } from "@/lib/reschedule";
import { listVisits, visitKey, visitWhen } from "@/lib/visits";

export const dynamic = "force-dynamic";

/** The client writes on their job: a note or reply, or C14-04 "Request a new time". */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");
  const { id } = await params;
  const back = (q: string) => redirectTo(`/jobs/${id}?${q}&open=messages#messages`);
  const d = await db();
  const job = await d
    .prepare("SELECT id, name, status, confirmed_start, proposed_start, duration_min FROM jobs WHERE id = ? AND user_id = ?")
    .bind(id, user.id)
    .first<{ id: string; name: string; status: string; confirmed_start: number | null; proposed_start: number | null; duration_min: number | null }>();
  if (!job) return redirectTo("/jobs");
  const form = await req.formData();
  const body = str(form.get("body")).slice(0, 5000);
  const resched = str(form.get("kind")) === "reschedule_request";
  if (!body) return back("error=" + encodeURIComponent("Write your message first."));
  if (resched && job.status !== "Confirmed") return back("error=" + encodeURIComponent("Only a booked job can be moved."));
  if (resched && (await rescheduleRequestsLeft(id)) <= 0) return back("error=" + encodeURIComponent(RESCHEDULE_USED_UP));

  // C14-04, BR-58: on a job with several visits the client names the visit to move,
  // and the notice window is counted from that visit's start.
  let lateFrom = job.confirmed_start;
  let text = body;
  if (resched) {
    const wanted = str(form.get("visit"));
    const agreed = (await listVisits(job)).filter((v) => v.status === "booked");
    const i = wanted ? agreed.findIndex((v) => visitKey(v) === wanted) : -1;
    if (i >= 0) {
      lateFrom = agreed[i].start;
      if (agreed.length > 1) text = `About visit ${i + 1} (${visitWhen(agreed[i])}): ${body}`;
    }
  }
  await d
    .prepare("INSERT INTO job_messages (id, job_id, author_id, author_name, kind, visibility, body) VALUES (?, ?, ?, ?, ?, 'client', ?)")
    .bind(ulid(), id, user.id, user.name ?? user.email, resched ? "reschedule_request" : "note", text)
    .run();
  // BR-29: asking to move a booking inside the notice window counts as a late
  // cancellation (one free a year). The page warns before this is sent.
  if (resched && (await isLate(lateFrom))) {
    const full = await loadJob(id, { forClient: false });
    const r = await chargeRules();
    const amount = Math.round((((full?.estimate ?? 0) * r.pct) / 100) * 100) / 100;
    if (amount > 0) await applyCharge({ client: { id: user.id, is_member: user.is_member }, jobId: id, jobName: job.name, kind: "late_reschedule", amount, by: user });
  }
  await notify({ kind: "office" }, {
    kind: resched ? "reschedule_request" : "client_note",
    title: `${resched ? "New time requested" : "Message from client"} — ${job.name}`,
    body: `${user.name ?? user.email} wrote:\n\n${text}`,
    link: `/admin/jobs/${id}?open=messages#messages`,
    jobId: id,
  });
  return back("ok=" + encodeURIComponent(resched ? "Sent. Solvo will send you a new proposal." : "Sent to Solvo."));
}

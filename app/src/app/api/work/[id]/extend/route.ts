import { NextRequest } from "next/server";
import { audit } from "@/lib/audit";
import { formatDateLong, lisbonDate, lisbonTime, lisbonToUnix } from "@/lib/availability";
import { db, now, ulid } from "@/lib/db";
import { sendInvite } from "@/lib/email";
import { busyBetween, planExtension } from "@/lib/extend";
import { redirectTo, str } from "@/lib/http";
import { notify } from "@/lib/notify";
import { staffJob } from "@/lib/workjob";
import { cancelVisitInvites } from "@/lib/visits";

export const dynamic = "force-dynamic";

/**
 * A6-13, A6-14, BR-47: change an active job's time on site.
 *
 *   end_today: a new end time today. Earlier shortens; later extends and
 *     moves the confirmed bookings it overlaps (the page has shown them).
 *   visit: another visit of the same job in free time (date, time, minutes).
 *   remove_visit: take back a later visit that has not happened yet.
 *
 * The job's own client is not notified: it was agreed with them on site.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await staffJob(id);
  if (!ctx) return redirectTo("/work");
  const { user, job } = ctx;
  const go = (k: "ok" | "error", m: string) => redirectTo(`/work/${id}?${k}=${encodeURIComponent(m)}#extend`);
  if (job.status !== "In progress" || !job.confirmed_start) return go("error", "Only a job in progress can be extended.");
  const form = await req.formData();
  const action = str(form.get("action"));
  const d = await db();
  const t = now();
  const start = job.confirmed_start;
  const oldEnd = start + (job.duration_min ?? 60) * 60;

  if (action === "end_today") {
    const end = str(form.get("end"));
    if (!/^\d{2}:\d{2}$/.test(end)) return go("error", "Give the new end time.");
    const newEnd = lisbonToUnix(lisbonDate(start), end);
    if (newEnd < start + 15 * 60) return go("error", "The job has to run at least 15 minutes.");
    if (newEnd === oldEnd) return go("ok", "No change.");
    const minutes = Math.round((newEnd - start) / 60);
    const event = (note: string) =>
      d
        .prepare("INSERT INTO job_events (id, job_id, from_status, to_status, by_user_id, note) VALUES (?, ?, 'In progress', 'In progress', ?, ?)")
        .bind(ulid(), id, user.id, note);
    if (newEnd < oldEnd) {
      await d.batch([
        d.prepare("UPDATE jobs SET duration_min = ?, updated_at = ? WHERE id = ?").bind(minutes, t, id),
        event(`Shortened on site: now ends ${end} (A6-13)`),
      ]);
      await audit(user, "job", id, "shorten", { end });
      return go("ok", `Shortened: now ends at ${end}.`);
    }
    const plan = await planExtension(job, newEnd);
    // The page listed what would move; refuse if that list has changed since.
    if (str(form.get("moves")) !== plan.moves.map((m) => m.id).join(","))
      return go("error", "The bookings after this one have changed. Check the list again before saving.");
    await d.batch([
      d.prepare("UPDATE jobs SET duration_min = ?, updated_at = ? WHERE id = ?").bind(minutes, t, id),
      event(`Extended on site: now ends ${end}${plan.moves.length ? `; moved ${plan.moves.map((m) => m.name).join(", ")}` : ""} (A6-13, A6-14)`),
      ...plan.moves.flatMap((m) => [
        d
          .prepare(
            `UPDATE jobs SET confirmed_start = ?, moved_from_start = COALESCE(moved_from_start, ?), moved_at = ?, updated_at = ?
              WHERE id = ? AND status = 'Confirmed' AND confirmed_start = ?`,
          )
          .bind(m.to, m.from, t, t, m.id, m.from),
        d
          .prepare("INSERT INTO job_events (id, job_id, from_status, to_status, by_user_id, note) VALUES (?, ?, 'Confirmed', 'Confirmed', ?, ?)")
          .bind(ulid(), m.id, user.id, `Moved from ${lisbonTime(m.from)} to ${lisbonTime(m.to)} because ${job.name} ran over (BR-47)`),
      ]),
    ]);
    await audit(user, "job", id, "extend", { end, moved: plan.moves.map((m) => ({ id: m.id, from: m.from, to: m.to })) });
    for (const m of plan.moves) {
      const body = `The job before yours is taking longer than planned, so your visit ${m.name} now starts at ${formatDateLong(m.to)} instead of ${lisbonTime(m.from)}.\n\nOpen the job to accept the new time, or cancel at no charge if it no longer suits you.`;
      await notify(
        { kind: "client", userId: m.user_id },
        { kind: "moved", title: `New time for ${m.name}: ${lisbonTime(m.to)}`, body, link: `/jobs/${m.id}`, jobId: m.id, urgent: true, email: false },
      );
      await sendInvite({
        to: m.email,
        attendees: [{ email: m.email, name: m.client_name ?? undefined }],
        subject: `New time — ${m.name}, ${formatDateLong(m.to)}`,
        method: "REQUEST",
        uid: `job-${m.id}@solvohome.com`,
        sequence: Math.floor(t / 60),
        summary: `Solvo — ${m.name}`,
        description: `Reference: ${m.name}`,
        dtstart: new Date(m.to * 1000),
        dtend: new Date((m.to + m.dur * 60) * 1000),
        template: "job-moved",
        relatedId: m.id,
        text: `${body}\n\n  Reference: ${m.name}\n  New time:  ${formatDateLong(m.to)}\n\nThe calendar invitation attached replaces the earlier one.\n\nSolvo Home Services`,
      });
    }
    if (plan.moves.length || plan.clashes.length) {
      await notify(
        { kind: "office" },
        {
          kind: "extension",
          title: `${job.name} extended to ${end}`,
          body: [
            plan.moves.length
              ? `Moved: ${plan.moves.map((m) => `${m.name} ${lisbonTime(m.from)} → ${lisbonTime(m.to)}`).join("; ")}. The clients have been told and can accept or cancel at no charge.`
              : "",
            plan.clashes.length ? `Now clashing, not moved: ${plan.clashes.map((c) => `${c.name} (${c.status}, ${lisbonTime(c.start)})`).join("; ")}.` : "",
          ]
            .filter(Boolean)
            .join("\n"),
          link: `/admin/calendar?view=day&date=${lisbonDate(start)}`,
          jobId: id,
        },
      );
    }
    return go("ok", `Extended: now ends at ${end}.${plan.moves.length ? ` ${plan.moves.length} booking(s) moved and their clients told.` : ""}`);
  }

  if (action === "visit") {
    const date = str(form.get("date"));
    const time = str(form.get("time"));
    const minutes = Math.round(Number(str(form.get("minutes"))));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return go("error", "Give the day and time of the next visit.");
    if (!(minutes >= 15 && minutes <= 12 * 60)) return go("error", "A visit is 15 minutes to 12 hours.");
    const vs = lisbonToUnix(date, time);
    if (vs < oldEnd) return go("error", "The next visit has to start after today's visit ends.");
    const busy = await busyBetween(vs, vs + minutes * 60, id);
    if (busy.length) return go("error", `That time is taken (${busy.join(", ")}). Pick a free slot.`);
    await d.batch([
      d.prepare("INSERT INTO job_visits (id, job_id, start, duration_min, created_by) VALUES (?, ?, ?, ?, ?)").bind(ulid(), id, vs, minutes, user.id),
      d
        .prepare("INSERT INTO job_events (id, job_id, from_status, to_status, by_user_id, note) VALUES (?, ?, 'In progress', 'In progress', ?, ?)")
        .bind(ulid(), id, user.id, `Another visit added: ${formatDateLong(vs)}, ${minutes} minutes (A6-13)`),
    ]);
    await audit(user, "job", id, "visit:add", { start: vs, minutes });
    return go("ok", `Next visit added: ${formatDateLong(vs)}.`);
  }

  if (action === "remove_visit") {
    // Only an agreed visit; a time still waiting for the client is the office's to withdraw.
    const vid = str(form.get("visit_id"));
    const ok = await d.prepare("SELECT 1 FROM job_visits WHERE id = ? AND job_id = ? AND status = 'booked' AND start > ?").bind(vid, id, t).first();
    if (ok) await cancelVisitInvites(id, [vid]);
    const [r] = await d.batch([
      d.prepare("DELETE FROM job_visits WHERE id = ? AND job_id = ? AND status = 'booked' AND start > ?").bind(vid, id, t),
      // A2-24: a new time proposed for this visit goes with it.
      d.prepare("DELETE FROM job_visits WHERE job_id = ? AND status = 'proposed' AND replaces = ?").bind(id, vid),
    ]);
    if (r.meta.changes) await audit(user, "job", id, "visit:remove", {});
    return go(r.meta.changes ? "ok" : "error", r.meta.changes ? "Visit removed." : "That visit has already started or is gone.");
  }
  return go("error", "Unknown action.");
}

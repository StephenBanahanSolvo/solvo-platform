import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { auditStmt } from "@/lib/audit";
import { canSeeFinances, isOffice } from "@/lib/authz";
import { formatDateLong, lisbonToUnix } from "@/lib/availability";
import { db, env, now, ulid } from "@/lib/db";
import { sendInvite } from "@/lib/email";
import { redirectTo, str } from "@/lib/http";
import { jobName, transition, TransitionError, type Status } from "@/lib/jobs";
import type { JobRow } from "@/lib/jobview";
import { notify } from "@/lib/notify";
import { calloutLine } from "@/lib/callout";
import { clashes, deadlineFor, pricedTypes } from "@/lib/proposal";
import { blockedBetween, blockedWords } from "@/lib/blocked";
import { eurExact, lineAmount } from "@/lib/rates";
import { PAYMENT_METHODS } from "@/lib/payment-methods";
import { lengthText } from "@/lib/format";
import { cancelVisitInvites, dropPendingSet, inviteVisits, parseVisitRows } from "@/lib/visits";

export const dynamic = "force-dynamic";

type LineIn = {
  type_key: string;
  type_label: string;
  description: string | null;
  mode: "hours" | "quote";
  hours: number | null;
  rate_eur: number | null;
  quote_eur: number | null;
};

const num = (v: FormDataEntryValue | null) => {
  const s = typeof v === "string" ? v.trim().replace(",", ".") : "";
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
};

/**
 * A2-02..06, A2-08 (reschedule), A2-11: send, revise or reschedule a
 * proposal, or confirm an emergency directly (BR-34). A2-29: or book a job
 * the client has already paid for, with no proposal and no email to them.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");
  if (!isOffice(user)) return redirectTo("/dashboard?denied=1");
  const { id } = await params;
  const back = (msg: string, ok = false) =>
    redirectTo(`/admin/jobs/${id}?${ok ? "ok" : "error"}=${encodeURIComponent(msg)}#proposal`);

  const d = await db();
  const job = await d.prepare("SELECT * FROM jobs WHERE id = ?").bind(id).first<JobRow>();
  if (!job) return redirectTo("/admin/jobs");
  const client = await d
    .prepare("SELECT id, email, name, is_member, client_code FROM users WHERE id = ?")
    .bind(job.user_id)
    .first<{ id: string; email: string; name: string | null; is_member: number; client_code: string | null }>();
  if (!client) return redirectTo("/admin/jobs");

  const form = await req.formData();
  const emergency = str(form.get("action")) === "emergency";
  const prepaidBooking = str(form.get("action")) === "prepaid";
  let prepaidAmount = 0;
  let prepaidMethod = "";
  if (prepaidBooking) {
    if (!canSeeFinances(user)) return back("You do not have access to money.");
    if (!["Draft", "Requested"].includes(job.status)) return back("Only a new job can be booked as paid in advance.");
    prepaidAmount = Math.round((num(form.get("prepaid_amount")) ?? NaN) * 100) / 100;
    if (!Number.isFinite(prepaidAmount) || prepaidAmount <= 0 || prepaidAmount > 100000) return back("Give the amount the client paid, in euros.");
    prepaidMethod = str(form.get("prepaid_method"));
    if (!PAYMENT_METHODS.includes(prepaidMethod)) return back("Choose how the client paid.");
  }
  if (!["Draft", "Requested", "Proposed", "Confirmed"].includes(job.status))
    return back(`A ${job.status.toLowerCase()} job cannot be proposed.`);
  if (emergency && !["Draft", "Requested"].includes(job.status))
    return back("Only a new request can be confirmed as an emergency.");

  // ---- time
  const date = str(form.get("date"));
  const time = str(form.get("time"));
  let duration = Math.round(num(form.get("duration")) ?? NaN);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return back("Give a date and a start time.");
  if (!Number.isFinite(duration) || duration < 15 || duration > 24 * 60)
    return back("Give how long it needs, in minutes (15 to 1440).");
  const start = lisbonToUnix(date, time);
  const t = now();
  if (start < t - (emergency ? 3600 : 0)) return back("That start time is in the past.");
  // A2-22: further visits on other days, approved together with the first.
  const parsed = parseVisitRows(form, lisbonToUnix, { firstLabel: 2, notBefore: t });
  if ("error" in parsed) return back(parsed.error);
  const extra = parsed.visits;
  if (extra.some((v) => v.start < start + duration * 60)) return back("Every further visit must come after the first one ends.");

  // ---- lines (BR-43)
  const { types, rates: r } = await pricedTypes(client, emergency);
  const count = Math.min(Number(str(form.get("line_count"))) || 0, 30);
  const lines: LineIn[] = [];
  for (let i = 0; i < count; i++) {
    const key = str(form.get(`line_type_${i}`));
    if (!key) continue;
    const type = types.find((x) => x.key === key);
    if (!type) return back(`Line ${i + 1}: unknown job type.`);
    const description = str(form.get(`line_desc_${i}`)).slice(0, 500) || null;
    const wantQuote = str(form.get(`line_mode_${i}`)) === "quote" || type.rate === null;
    if (wantQuote) {
      const q = num(form.get(`line_quote_${i}`));
      if (q === null || Number.isNaN(q) || q <= 0) return back(`Line ${i + 1} (${type.label}): give the subtotal.`);
      lines.push({ type_key: key, type_label: type.label, description, mode: "quote", hours: null, rate_eur: null, quote_eur: q });
    } else {
      const h = num(form.get(`line_hours_${i}`));
      if (h === null || Number.isNaN(h) || h <= 0 || h > 200) return back(`Line ${i + 1} (${type.label}): give the estimated hours.`);
      lines.push({ type_key: key, type_label: type.label, description, mode: "hours", hours: h, rate_eur: type.rate, quote_eur: null });
    }
  }
  if (!lines.length) return back("Add at least one line: a job type with hours or a subtotal.");
  // A2-16: the visit is at least as long as the hourly lines, rounded up to a quarter hour, so the client sees one length.
  const lineMinutes = Math.ceil((lines.reduce((m, l) => m + (l.mode === "hours" ? l.hours ?? 0 : 0), 0) * 60) / 15) * 15;
  // With several visits the office has split the time itself (A2-22): the lines' hours are the total across them.
  if (lineMinutes > duration && !extra.length) duration = Math.min(lineMinutes, 24 * 60);
  // A2-17: an optional estimate of materials, shown to the client. Null when
  // the toggle is off; the bill still uses the materials logged on the job.
  const matRaw = form.get("materials_estimate");
  const matEst = matRaw === null || str(matRaw) === "" ? null : Math.round((num(matRaw) ?? NaN) * 100) / 100;
  if (matEst !== null && (!Number.isFinite(matEst) || matEst < 0 || matEst > 100000))
    return back("The estimated materials must be an amount in euros.");
  // BR-04/BR-43: one call-out per job, waived for members within the monthly
  // allowance. BR-09: an emergency carries the emergency call-out instead.
  // A2-29: a job paid in advance has an agreed price, so no call-out line is added.
  if (!emergency && !prepaidBooking) lines.unshift(await calloutLine(client, start, id));
  if (emergency) {
    lines.unshift({
      type_key: "callout",
      type_label: "Emergency call-out",
      description: null,
      mode: "quote",
      hours: null,
      rate_eur: null,
      quote_eur: r.emergencyCallout,
    });
  }

  // ---- clash (A5-05)
  if (str(form.get("clash_ok")) !== "1") {
    const c = await clashes(start, duration, id);
    if (c.length)
      return back(
        `That time overlaps ${c.map((x) => `${x.name} (${x.status.toLowerCase()})`).join(", ")}. Tick "Send anyway" to propose it regardless.`,
      );
    // A5-08, A5-09: your own blocked time and Google Calendar busy time.
    const b = await blockedBetween(start, start + duration * 60);
    if (b.length) return back(`That time is ${b.map(blockedWords).join(", ")}. Tick "Send anyway" to propose it regardless.`);
    for (const [i, v] of extra.entries()) {
      const cv = await clashes(v.start, v.duration_min, id);
      if (cv.length)
        return back(`Visit ${i + 2} overlaps ${cv.map((x) => `${x.name} (${x.status.toLowerCase()})`).join(", ")}. Tick "Send anyway" to propose it regardless.`);
      const bv = await blockedBetween(v.start, v.start + v.duration_min * 60);
      if (bv.length) return back(`Visit ${i + 2} is ${bv.map(blockedWords).join(", ")}. Tick "Send anyway" to propose it regardless.`);
    }
  }

  // ---- deadline (BR-31/32), editable (A2-03)
  let deadline: number | null = null;
  if (!emergency && !prepaidBooking) {
    const override = str(form.get("deadline"));
    if (override) {
      const [dd, tt] = override.split("T");
      deadline = /^\d{4}-\d{2}-\d{2}$/.test(dd ?? "") && /^\d{2}:\d{2}/.test(tt ?? "") ? lisbonToUnix(dd, tt.slice(0, 5)) : NaN;
      if (!Number.isFinite(deadline) || deadline <= t) return back("The response deadline must be in the future.");
      if (deadline > start) return back("The response deadline must be before the start.");
    } else {
      deadline = await deadlineFor(t, start);
    }
  }

  // ---- assignees (A2-11, B-08)
  const staffIds = form.getAll("assignees").map((v) => (typeof v === "string" ? v : ""));
  const { results: staff } = await d.prepare("SELECT id FROM users WHERE role = 'admin'").all<{ id: string }>();
  const assign = [...new Set(staffIds)].filter((x) => (staff ?? []).some((s) => s.id === x));
  const { results: before } = await d.prepare("SELECT user_id FROM job_assignees WHERE job_id = ?").bind(id).all<{ user_id: string }>();
  const newlyAssigned = assign.filter((x) => !(before ?? []).some((b) => b.user_id === x));

  const note = str(form.get("proposal_note")).slice(0, 3000) || null;

  const total = lines.reduce((s, l) => s + lineAmount(l), 0) + (matEst ?? 0);
  // J-06: a job the office created has no type yet; it takes the first line's.
  const firstLabel = lines.find((l) => l.type_key !== "callout")?.type_label ?? null;
  const naming: Record<string, string> =
    !job.type && firstLabel ? { type: firstLabel, name: jobName(client.client_code, job.job_seq, firstLabel) } : {};
  const e = await env();
  // The booked visits still to come, whose invitations go if this proposal replaces them.
  const { results: booked } = await d
    .prepare("SELECT id FROM job_visits WHERE job_id = ? AND status = 'booked' AND start > ?")
    .bind(id, t)
    .all<{ id: string }>();
  const wasBooked = (booked ?? []).map((b) => b.id);
  try {
    if (emergency) {
      await transition({
        jobId: id,
        from: job.status as Status,
        to: "Confirmed",
        by: "office",
        user,
        emergency: true,
        set: {
          ...naming,
          is_emergency: 1,
          materials_estimate_eur: matEst,
          proposed_start: start,
          confirmed_start: start,
          duration_min: duration,
          confirmed_at: t,
          proposal_note: note,
          response_deadline: null,
          changes_requested_at: null,
        },
        note: "Emergency: confirmed directly (BR-34)",
      });
    } else if (prepaidBooking) {
      // A2-29: through Proposed, as the office records the client's agreement (A2-28).
      await transition({
        jobId: id,
        from: job.status as Status,
        to: "Proposed",
        by: "office",
        user,
        set: { ...naming, proposed_start: start, duration_min: duration, proposal_note: note, materials_estimate_eur: matEst, proposed_at: t, response_deadline: null, changes_requested_at: null, use_credit: 0 },
        note: "Paid in advance: booked without a proposal",
      });
      await transition({
        jobId: id,
        from: "Proposed",
        to: "Confirmed",
        by: "office",
        user,
        agreedForClient: true,
        set: { confirmed_start: start, confirmed_at: t, prepaid_eur: prepaidAmount, prepaid_method: prepaidMethod, prepaid_at: t },
        note: `Paid in advance: ${eurExact(prepaidAmount)} by ${prepaidMethod}, recorded by ${user.name ?? user.email}`,
      });
    } else {
      await transition({
        jobId: id,
        from: job.status as Status,
        to: "Proposed",
        by: "office",
        user,
        set: {
          ...naming,
          proposed_start: start,
          duration_min: duration,
          proposal_note: note,
          materials_estimate_eur: matEst,
          proposed_at: t,
          response_deadline: deadline,
          changes_requested_at: null,
        },
        note: job.status === "Confirmed" ? "Rescheduled: new proposal sent" : job.status === "Proposed" ? "Proposal revised" : "Proposal sent",
      });
    }
  } catch (err) {
    if (err instanceof TransitionError) return back(err.message);
    throw err;
  }

  // Written only once the status has moved, so a proposal that loses a race
  // (the client answered first) leaves the job's visits as they were.
  // A sent proposal replaces any set of more visits still waiting (A2-23),
  // and the booked visits still to come; their invitations are withdrawn (C14-03).
  await dropPendingSet(id);
  await cancelVisitInvites(id, wasBooked);
  // ---- write lines, assignees and visits
  await d.batch([
    d.prepare("DELETE FROM job_lines WHERE job_id = ?").bind(id),
    ...lines.map((l, i) =>
      d
        .prepare(
          `INSERT INTO job_lines (id, job_id, sort_order, type_key, type_label, description, mode, hours, rate_eur, quote_eur)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(ulid(), id, i, l.type_key, l.type_label, l.description, l.mode, l.hours, l.rate_eur, l.quote_eur),
    ),
    d.prepare("DELETE FROM job_assignees WHERE job_id = ?").bind(id),
    // A2-22: the visits still to come are replaced by the ones in this proposal; past visits stay.
    d.prepare("DELETE FROM job_visits WHERE job_id = ? AND start > ?").bind(id, t),
    ...extra.map((v) =>
      d
        .prepare("INSERT INTO job_visits (id, job_id, start, duration_min, created_by, status) VALUES (?, ?, ?, ?, ?, ?)")
        .bind(ulid(), id, v.start, v.duration_min, user.id, emergency || prepaidBooking ? "booked" : "proposed"),
    ),
    ...assign.map((u) => d.prepare("INSERT INTO job_assignees (job_id, user_id) VALUES (?, ?)").bind(id, u)),
    await auditStmt(user, "job", id, emergency ? "emergency" : prepaidBooking ? "prepaid" : "proposal", {
      start,
      duration,
      deadline,
      lines,
      assign,
      visits: extra,
      ...(prepaidBooking ? { prepaid: prepaidAmount, method: prepaidMethod } : {}),
    }),
  ]);

  // A2-14: a PDF quote attached while drafting stays internal until the
  // proposal goes out; sending it shows the quote to the client.
  await d
    .prepare("UPDATE documents SET client_visible = 1, updated_at = ? WHERE job_id = ? AND type = 'quote' AND client_visible = 0")
    .bind(t, id)
    .run();

  const firstWhen = formatDateLong(start);
  const when = extra.length
    ? `${firstWhen} (visit 1 of ${extra.length + 1})`
    : firstWhen;
  const visitLines = extra.length
    ? `\n  Visits:   ${[{ start, duration_min: duration }, ...extra].map((v, i) => `${i + 1}. ${formatDateLong(v.start)}, about ${lengthText(v.duration_min)}`).join("\n            ")}`
    : "";
  if (prepaidBooking) {
    // A2-29: nothing is emailed; the client sees the booking on their job page.
    await d
      .prepare("INSERT INTO job_messages (id, job_id, author_id, author_name, kind, visibility, body) VALUES (?, ?, ?, ?, 'system', 'client', ?)")
      .bind(ulid(), id, user.id, user.name ?? "Solvo", `Booked: ${when}, about ${lengthText(duration)}. Paid in advance: ${eurExact(prepaidAmount)} by ${prepaidMethod}.`)
      .run();
  } else if (emergency) {
    await sendInvite({
      to: client.email,
      attendees: [{ email: client.email, name: client.name ?? undefined }],
      subject: `Emergency call-out confirmed — ${formatDateLong(start)}`,
      method: "REQUEST",
      uid: `job-${id}@solvohome.com`,
      sequence: Math.floor(t / 60),
      summary: `Solvo — ${job.name}`,
      description: `Reference: ${job.name}`,
      dtstart: new Date(start * 1000),
      dtend: new Date((start + duration * 60) * 1000),
      template: "job-emergency-confirmed",
      relatedId: id,
      text: `We are on the way.\n\n  Reference: ${job.name}\n  Arriving:  ${when}\n\nEmergency rates apply: ${eurExact(r.emergencyCallout)} call-out plus ${eurExact(r.emergencyHourly)} an hour.\n\n${e.SITE_URL}/jobs/${id}\n\nSolvo Home Services`,
    });
    // C14-03: the later visits of an emergency are booked at once, so they get invitations too.
    if (extra.length) await inviteVisits(id, job.name, client, "booked");
  } else {
    const deadlineText = deadline ? formatDateLong(deadline) : "";
    const revised = job.status === "Proposed" || job.status === "Confirmed";
    await d
      .prepare("INSERT INTO job_messages (id, job_id, author_id, author_name, kind, visibility, body) VALUES (?, ?, ?, ?, 'system', 'client', ?)")
      .bind(ulid(), id, user.id, user.name ?? "Solvo", `${revised ? "Revised proposal sent" : "Proposal sent"}: ${when}, about ${lengthText(duration)}, estimate ${eurExact(total)}${matEst ? ` including about ${eurExact(matEst)} of materials` : ""}.`)
      .run();
    await notify(
      { kind: "client", userId: client.id },
      {
        kind: "proposal",
        title: `${revised ? "Revised proposal" : "Your proposal is ready"} — ${job.name}`,
        body: `Solvo proposes:\n\n  When:     ${when}\n  Expected: about ${lengthText(duration)}${extra.length ? " for the first visit" : ""}${visitLines}\n  Estimate: ${eurExact(total)}${matEst ? ` (including about ${eurExact(matEst)} of materials)` : ""}\n${note ? `\n${note}\n` : ""}\nPlease accept, ask for changes or decline by ${deadlineText}. After that the time is released.`,
        link: `/jobs/${id}`,
        jobId: id,
      },
    );
  }
  // A2-11: the technician is told when assigned, and told again when an
  // assignment they already hold changes (time, length, lines).
  for (const u of assign) {
    const isNew = newlyAssigned.includes(u);
    await notify(
      { kind: "user", userId: u },
      {
        kind: isNew ? "assigned" : "job_changed",
        title: `${isNew ? "Job assigned to you" : "Job changed"} — ${job.name}`,
        body: `${job.name}\n${emergency ? "EMERGENCY — confirmed, " : prepaidBooking ? "Booked (paid in advance): " : "Proposed to the client, not yet accepted: "}${when}, about ${lengthText(duration)}.`,
        link: `/work/${id}`,
        jobId: id,
        urgent: emergency,
      },
    );
  }

  if (prepaidBooking)
    return back(`Booked for ${when}, paid in advance (${eurExact(prepaidAmount)} by ${prepaidMethod}). Nothing was emailed to the client.`, true);
  // BR-59: nothing goes to an office-run account; the office records their answer (A4-18).
  const officeRun = !!(await d.prepare("SELECT 1 FROM users WHERE id = ? AND office_run = 1").bind(job.user_id).first());
  if (officeRun)
    return back(emergency ? "Emergency confirmed. This account is office-run, so nothing was sent: tell the client yourself." : "Proposal saved. This account is office-run, so nothing was sent: when the client agrees, mark the estimate as agreed.", true);
  return back(emergency ? "Emergency confirmed and the client told." : "Proposal sent to the client.", true);
}

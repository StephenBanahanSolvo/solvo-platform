import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { isOffice } from "@/lib/authz";
import { formatDateLong, lisbonToUnix } from "@/lib/availability";
import { blockedBetween, blockedWords } from "@/lib/blocked";
import { db, now, ulid } from "@/lib/db";
import { redirectTo, str } from "@/lib/http";
import type { JobRow } from "@/lib/jobview";
import { notify } from "@/lib/notify";
import { clashes, deadlineFor, pricedTypes } from "@/lib/proposal";
import { eurExact, lineAmount } from "@/lib/rates";
import { lengthText } from "@/lib/format";
import { bookPendingSet, dropPendingSet, listVisits, moveWarnings, parseVisitRows, visitKey, visitWhen } from "@/lib/visits";

export const dynamic = "force-dynamic";

const num = (v: FormDataEntryValue | null) => {
  const s = typeof v === "string" ? v.trim().replace(",", ".") : "";
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
};

/**
 * A2-23, C14-20, BR-58: on a Confirmed or In progress job the office proposes
 * more visits (and optionally extra work) for the client to approve, or
 * withdraws a set that is still waiting. The job keeps its status and the
 * visits already agreed. Visits proposed while a set waits join that set.
 * A2-26: when the client already agreed the times in person or by phone, the
 * office books them straight away ("agreed" on the form), or books a set that
 * is waiting (action "agree"); the client is told, not asked.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");
  if (!isOffice(user)) return redirectTo("/dashboard?denied=1");
  const { id } = await params;
  const back = (msg: string, ok = false) =>
    redirectTo(`/admin/jobs/${id}?${ok ? "ok" : "error"}=${encodeURIComponent(msg)}${ok ? "" : "&open=visits"}#visits`);
  const d = await db();
  const job = await d.prepare("SELECT * FROM jobs WHERE id = ?").bind(id).first<JobRow>();
  if (!job) return redirectTo("/admin/jobs");
  if (!["Confirmed", "In progress"].includes(job.status)) return back("More visits can be proposed on a booked job only.");
  const form = await req.formData();
  const action = str(form.get("action"));
  const t = now();

  if (action === "withdraw") {
    await dropPendingSet(id);
    await audit(user, "job", id, "visits:withdrawn", {});
    await notify({ kind: "client", userId: job.user_id }, {
      kind: "job_changed",
      title: `Extra visits withdrawn — ${job.name}`,
      body: "Solvo has withdrawn the extra visits it proposed. The visits already agreed stay booked.",
      link: `/jobs/${id}`,
      jobId: id,
      email: false,
    });
    return back("The extra visits were withdrawn and the client told.", true);
  }
  const agreed = str(form.get("agreed")) === "1";
  if (action === "agree") return agreeNow();
  // A2-26: booking straight away covers only what is on this form, so a set
  // still waiting for the client is settled first (booked or withdrawn).
  if (agreed && job.visits_proposed_at)
    return back("Other visits are still waiting for the client's answer. Book those as agreed, or withdraw them, first.");
  if (action === "move") return move();
  if (action !== "propose") return back("Unknown action.");

  const existing = await listVisits(job);
  const parsed = parseVisitRows(form, lisbonToUnix, { firstLabel: existing.filter((v) => !v.replaces).length + 1, notBefore: t });
  if ("error" in parsed) return back(parsed.error);
  const add = parsed.visits;
  if (!add.length) return back("Add at least one visit: a date, a start time and a length.");
  for (const v of add)
    if (existing.some((e) => v.start < e.start + e.duration_min * 60 && e.start < v.start + v.duration_min * 60))
      return back("A new visit overlaps one of this job's own visits.");

  if (str(form.get("clash_ok")) !== "1") {
    for (const v of add) {
      const c = await clashes(v.start, v.duration_min, id);
      if (c.length) return back(`${formatDateLong(v.start)} overlaps ${c.map((x) => `${x.name} (${x.status.toLowerCase()})`).join(", ")}. Tick "Send anyway" to propose it regardless.`);
      const b = await blockedBetween(v.start, v.start + v.duration_min * 60);
      if (b.length) return back(`${formatDateLong(v.start)} is ${b.map(blockedWords).join(", ")}. Tick "Send anyway" to propose it regardless.`);
    }
  }

  // Optional extra work, priced as in a proposal (A2-02); billed only once approved.
  const client = await d.prepare("SELECT id, is_member FROM users WHERE id = ?").bind(job.user_id).first<{ id: string; is_member: number }>();
  const { types } = await pricedTypes(client ?? { id: job.user_id, is_member: 0 }, !!job.is_emergency);
  const count = Math.min(Number(str(form.get("line_count"))) || 0, 30);
  const lines: { type_key: string; type_label: string; description: string | null; mode: "hours" | "quote"; hours: number | null; rate_eur: number | null; quote_eur: number | null }[] = [];
  for (let i = 0; i < count; i++) {
    const key = str(form.get(`line_type_${i}`));
    if (!key) continue;
    const type = types.find((x) => x.key === key);
    if (!type) return back(`Extra work line ${i + 1}: unknown job type.`);
    const description = str(form.get(`line_desc_${i}`)).slice(0, 500) || null;
    if (str(form.get(`line_mode_${i}`)) === "quote" || type.rate === null) {
      const q = num(form.get(`line_quote_${i}`));
      if (q === null || Number.isNaN(q) || q <= 0) return back(`Extra work line ${i + 1}: give the subtotal.`);
      lines.push({ type_key: key, type_label: type.label, description, mode: "quote", hours: null, rate_eur: null, quote_eur: q });
    } else {
      const h = num(form.get(`line_hours_${i}`));
      if (h === null || Number.isNaN(h) || h <= 0 || h > 200) return back(`Extra work line ${i + 1}: give the estimated hours.`);
      lines.push({ type_key: key, type_label: type.label, description, mode: "hours", hours: h, rate_eur: type.rate, quote_eur: null });
    }
  }

  const note = str(form.get("visits_note")).slice(0, 3000) || null;
  const allNew = [...existing.filter((v) => v.status === "proposed" && v.id && !v.replaces), ...add].sort((a, b) => a.start - b.start);
  // BR-31 from the first new visit (A2-23), counting moves still waiting (A2-24),
  // and never after the agreed time of a visit that a waiting move would change.
  const waitingMoves = existing.filter((v) => v.status === "proposed" && v.replaces);
  const deadline = Math.min(
    await deadlineFor(t, Math.min(allNew[0].start, ...waitingMoves.map((v) => v.start))),
    ...waitingMoves.map((m) => existing.find((b) => b.status === "booked" && visitKey(b) === m.replaces)?.start ?? Infinity),
  );
  const { results: maxSort } = await d.prepare("SELECT COALESCE(MAX(sort_order), 0) AS m FROM job_lines WHERE job_id = ?").bind(id).all<{ m: number }>();
  const base = (maxSort?.[0]?.m ?? 0) + 1;
  await d.batch([
    ...add.map((v) =>
      d
        .prepare("INSERT INTO job_visits (id, job_id, start, duration_min, created_by, status) VALUES (?, ?, ?, ?, ?, 'proposed')")
        .bind(ulid(), id, v.start, v.duration_min, user.id),
    ),
    ...lines.map((l, i) =>
      d
        .prepare(
          `INSERT INTO job_lines (id, job_id, sort_order, type_key, type_label, description, mode, hours, rate_eur, quote_eur, pending)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        )
        .bind(ulid(), id, base + i, l.type_key, l.type_label, l.description, l.mode, l.hours, l.rate_eur, l.quote_eur),
    ),
    d
      .prepare(
        "UPDATE jobs SET visits_proposed_at = ?, visits_deadline = ?, visits_note = ?, visits_changes_note = NULL, visits_changes_at = NULL, updated_at = ? WHERE id = ?",
      )
      .bind(t, deadline, note, t, id),
  ]);
  await audit(user, "job", id, "visits:proposed", { visits: add, lines, deadline, agreed });
  if (agreed) return agreeNow();

  const { results: pend } = await d
    .prepare("SELECT mode, hours, rate_eur, quote_eur FROM job_lines WHERE job_id = ? AND pending = 1")
    .bind(id)
    .all<{ mode: "hours" | "quote"; hours: number | null; rate_eur: number | null; quote_eur: number | null }>();
  const extraWork = (pend ?? []).reduce((m, l) => m + lineAmount(l), 0);
  const list = allNew.map((v) => `  - ${formatDateLong(v.start)}, about ${lengthText(v.duration_min)}`).join("\n");
  await d
    .prepare("INSERT INTO job_messages (id, job_id, author_id, author_name, kind, visibility, body) VALUES (?, ?, ?, ?, 'system', 'client', ?)")
    .bind(ulid(), id, user.id, user.name ?? "Solvo", `More visits proposed:\n${list}${extraWork ? `\nExtra work: ${eurExact(extraWork)}` : ""}`)
    .run();
  await notify({ kind: "client", userId: job.user_id }, {
    kind: "proposal",
    title: `More visits proposed — ${job.name}`,
    body: `To finish ${job.name}, Solvo proposes ${allNew.length === 1 ? "another visit" : `${allNew.length} more visits`}:\n\n${list}\n${extraWork ? `\nExtra work: ${eurExact(extraWork)}, added to the estimate.\n` : ""}${note ? `\n${note}\n` : ""}\nPlease approve, ask for changes or decline by ${formatDateLong(deadline)}. The visits already agreed stay booked whatever you decide.`,
    link: `/jobs/${id}`,
    jobId: id,
  });
  return back(`Sent to the client for approval (answer by ${formatDateLong(deadline)}).`, true);

  /**
   * A2-24: move one booked visit still to come, and optionally shift the later
   * visits by the same amount. The new times go to the client for approval
   * (C14-20) as part of the pending set; the agreed times stay booked until
   * the client answers.
   */
  async function move() {
    const key = str(form.get("visit"));
    const date = str(form.get("move_date"));
    const time = str(form.get("move_time"));
    const len = Math.round(Number(str(form.get("move_len"))));
    const shift = str(form.get("shift_later")) === "1";
    const visits = await listVisits(job!);
    const booked = visits.filter((v) => v.status === "booked");
    const target = booked.find((v) => visitKey(v) === key);
    if (!target) return back("That visit is not booked any more.");
    if (target.start <= t) return back("Only a visit still to come can be moved.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return back("Give the new date and start time.");
    if (!Number.isFinite(len) || len < 15 || len > 24 * 60) return back("Give the visit's length in minutes (15 to 1440).");
    const newStart = lisbonToUnix(date, time);
    if (newStart <= t) return back("That new time is in the past.");
    const delta = newStart - target.start;
    if (delta === 0 && len === target.duration_min) return back("That is the time it already has.");

    // The visits that move: the chosen one, and the later ones too if asked.
    const moving = booked.filter((v) => v === target || (shift && v.start > target.start && v.start > t));
    const moved = moving.map((v) => ({
      key: visitKey(v),
      start: v === target ? newStart : v.start + delta,
      duration_min: v === target ? len : v.duration_min,
    }));
    // Each booked visit where it would be: moved now, or by a move still waiting, or where it is.
    const waitingMove = (k: string) => visits.find((w) => w.status === "proposed" && w.replaces === k);
    const after = booked.map((v) => {
      const k = visitKey(v);
      const m = moved.find((x) => x.key === k);
      if (m) return m;
      const w = waitingMove(k);
      return { key: k, start: (w ?? v).start, duration_min: (w ?? v).duration_min };
    });
    // Also against more visits still waiting for the client.
    const all = [...after, ...visits.filter((v) => v.status === "proposed" && !v.replaces).map((v) => ({ key: "new", start: v.start, duration_min: v.duration_min }))];
    for (let i = 0; i < all.length; i++)
      for (let j = i + 1; j < all.length; j++)
        if (all[i].start < all[j].start + all[j].duration_min * 60 && all[j].start < all[i].start + all[i].duration_min * 60)
          return back("The new time overlaps another visit of this job.");

    // Warn, without blocking: a different order or visits closer together.
    const warn = moveWarnings(booked.map((v) => ({ key: visitKey(v), start: v.start, duration_min: v.duration_min })), after);
    if (warn.length && str(form.get("order_ok")) !== "1")
      return back(`Check before sending: ${warn.join(", and ")}. If that is fine (for example drying times allow it), tick "Move anyway" and send again.`);
    if (str(form.get("clash_ok")) !== "1") {
      for (const m of moved) {
        const c = (await clashes(m.start, m.duration_min, id)).filter((x) => x.id !== id);
        if (c.length) return back(`${formatDateLong(m.start)} overlaps ${c.map((x) => `${x.name} (${x.status.toLowerCase()})`).join(", ")}. Tick "Send anyway" to propose it regardless.`);
        const b = await blockedBetween(m.start, m.start + m.duration_min * 60);
        if (b.length) return back(`${formatDateLong(m.start)} is ${b.map(blockedWords).join(", ")}. Tick "Send anyway" to propose it regardless.`);
      }
    }

    const note = str(form.get("move_note")).slice(0, 3000) || null;
    const waiting = visits.filter((v) => v.status === "proposed" && v.id);
    const firstNew = Math.min(...moved.map((m) => m.start), ...waiting.filter((w) => !moved.some((m) => m.key === w.replaces)).map((w) => w.start));
    // The client must answer before any visit being moved would have happened at its agreed time.
    const movingFrom = Math.min(
      ...moving.map((v) => v.start),
      ...waiting.filter((w) => w.replaces).map((w) => booked.find((b) => visitKey(b) === w.replaces)?.start ?? Infinity),
    );
    const deadline = Math.min(await deadlineFor(t, firstNew), movingFrom);
    await d.batch([
      // A newer move of the same visit replaces the one still waiting.
      ...moved.map((m) => d.prepare("DELETE FROM job_visits WHERE job_id = ? AND status = 'proposed' AND replaces = ?").bind(id, m.key)),
      ...moved.map((m) =>
        d
          .prepare("INSERT INTO job_visits (id, job_id, start, duration_min, created_by, status, replaces) VALUES (?, ?, ?, ?, ?, 'proposed', ?)")
          .bind(ulid(), id, m.start, m.duration_min, user!.id, m.key),
      ),
      d
        .prepare(
          `UPDATE jobs SET visits_proposed_at = ?, visits_deadline = ?, visits_note = COALESCE(?, visits_note),
                  visits_changes_note = NULL, visits_changes_at = NULL, updated_at = ? WHERE id = ?`,
        )
        .bind(t, deadline, note, t, id),
    ]);
    await audit(user!, "job", id, "visits:move_proposed", { moved, shift, deadline, warnings: warn, agreed });
    if (agreed) return agreeNow();

    const label = (k: string) => `Visit ${booked.findIndex((v) => visitKey(v) === k) + 1}`;
    const list = moved
      .map((m) => {
        const old = booked.find((v) => visitKey(v) === m.key)!;
        return `  - ${label(m.key)}: ${visitWhen(old)} → ${visitWhen(m)}`;
      })
      .join("\n");
    await d
      .prepare("INSERT INTO job_messages (id, job_id, author_id, author_name, kind, visibility, body) VALUES (?, ?, ?, ?, 'system', 'client', ?)")
      .bind(ulid(), id, user!.id, user!.name ?? "Solvo", `New visit times proposed:\n${list}`)
      .run();
    await notify({ kind: "client", userId: job!.user_id }, {
      kind: "proposal",
      title: `New visit times proposed — ${job!.name}`,
      body: `Solvo proposes new times for ${moved.length === 1 ? "a visit" : `${moved.length} visits`} on ${job!.name}:\n\n${list}\n${note ? `\n${note}\n` : ""}\nPlease approve, ask for changes or decline by ${formatDateLong(deadline)}. Until you answer, your visits stay at the times already agreed.`,
      link: `/jobs/${id}#more-visits`,
      jobId: id,
    });
    return back(`New times sent to the client for approval (answer by ${formatDateLong(deadline)}).`, true);
  }

  /**
   * A2-26: book the waiting set as agreed with the client in person or by
   * phone. The job history says who recorded it; the client is told (with
   * calendar invitations) instead of being asked to approve.
   */
  async function agreeNow() {
    const fresh = await d.prepare("SELECT * FROM jobs WHERE id = ?").bind(id).first<JobRow>();
    if (!fresh?.visits_proposed_at) return back("There are no visits waiting for the client.");
    const client = await d.prepare("SELECT email, name FROM users WHERE id = ?").bind(fresh.user_id).first<{ email: string; name: string | null }>();
    if (!client) return back("The client could not be found.");
    const who = user!.name ?? user!.email;
    const booked = await bookPendingSet(fresh, user!, client, (l) => `Visit times agreed with the client in person or by phone, recorded by ${who}: ${l}`);
    if (!booked) return back("These visits have just changed. Please look again.");
    await audit(user!, "job", id, "visits:agreed_for_client", {});
    await d
      .prepare("INSERT INTO job_messages (id, job_id, author_id, author_name, kind, visibility, body) VALUES (?, ?, ?, ?, 'system', 'client', ?)")
      .bind(ulid(), id, user!.id, who, `Visits booked as agreed with you: ${booked.list}`)
      .run();
    await notify({ kind: "client", userId: fresh.user_id }, {
      kind: "confirmed",
      title: `Visits booked — ${fresh.name}`,
      body: `As agreed with Solvo, these visits for ${fresh.name} are booked: ${booked.list}. Calendar invitations are on their way.`,
      link: `/jobs/${id}`,
      jobId: id,
      email: false,
    });
    await notify({ kind: "technicians", jobId: id }, { kind: "confirmed", title: `Visits booked — ${fresh.name}`, body: `${fresh.name} now has visits booked on ${booked.list}.`, link: `/work/${id}`, jobId: id });
    return back(`Booked as agreed with the client: ${booked.list}. The client has been sent calendar invitations.`, true);
  }
}

import { billedQuarters, billingGraceMinutes } from "@/lib/billing-time";
import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { auditStmt } from "@/lib/audit";
import { canSeeFinances, isOffice } from "@/lib/authz";
import { bill, materials } from "@/lib/bill";
import { takeStmt } from "@/lib/credit";
import { db, now, ulid } from "@/lib/db";
import { redirectTo, str } from "@/lib/http";
import { transition, TransitionError } from "@/lib/jobs";
import { loadJob } from "@/lib/jobview";
import { notify } from "@/lib/notify";
import { eurExact } from "@/lib/rates";
import { pricedTypes } from "@/lib/proposal";
import { PAYMENT_METHODS } from "@/lib/payment-methods";
import { storeJobFile } from "@/lib/jobfiles";
import { fileReceipt } from "@/lib/receipt";

export const dynamic = "force-dynamic";

/**
 * A6-09 / BR-44: the office checks a completed job, may correct the report,
 * hours and margins, then releases it (→ Completed, client told, report on
 * C14) or sends it back to the technician. Releasing is when credit is
 * applied (BR-17, C17-01): once, and the amount is kept on the job.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  if (!me) return redirectTo("/login");
  if (!isOffice(me)) return redirectTo("/dashboard?denied=1");
  const { id } = await params;
  const go = (k: "ok" | "error", m: string) => redirectTo(`/admin/jobs/${id}?${k}=${encodeURIComponent(m)}#review`);
  const d = await db();
  const full0 = await loadJob(id, { forClient: false });
  if (!full0 || full0.job.status !== "Under review") return go("error", "This job is not waiting for review.");
  const form = await req.formData();
  const action = str(form.get("action"));
  const t = now();
  // A2-30: the client has already paid for this job; release it as paid, with no invoice.
  const paidMethod = str(form.get("paid_method"));
  if (action === "release_paid") {
    if (!canSeeFinances(me)) return go("error", "You do not have access to money.");
    if (full0.job.prepaid_eur != null) return go("error", "This job was paid in advance: use Release to the client.");
    if (!PAYMENT_METHODS.includes(paidMethod)) return go("error", "Pick how the client paid, then Release as already paid.");
  }

  if (action === "send_back") {
    try {
      await transition({ jobId: id, from: "Under review", to: "In progress", by: "office", user: me, note: str(form.get("note")) || "Sent back to the technician" });
    } catch (e) {
      if (e instanceof TransitionError) return go("error", e.message);
      throw e;
    }
    await notify({ kind: "technicians", jobId: id }, { kind: "sent_back", title: `Sent back — ${full0.job.name}`, body: str(form.get("note")) || "The office has sent this job back to you.", link: `/work/${id}`, jobId: id });
    return go("ok", "Sent back to the technician.");
  }

  // Corrections first (report, hours, margins), then release.
  const stmts: D1PreparedStatement[] = [];
  const report = str(form.get("report")).slice(0, 10000);
  if (report) stmts.push(d.prepare("UPDATE jobs SET report_text = ?, updated_at = ? WHERE id = ?").bind(report, t, id));
  const grace = await billingGraceMinutes();
  for (const l of full0.lines) {
    if (l.mode !== "hours") continue;
    const raw = str(form.get(`actual_${l.id}`));
    if (!raw) continue;
    const h = Number(raw.replace(",", "."));
    if (!Number.isFinite(h) || h < 0 || h > 200) return go("error", "Hours must be a number.");
    // BR-46: billed in quarter hours, rounded up after the grace (1.4 h, 9 minutes over, becomes 1.5; 1.05 h, 3 minutes over, stays 1).
    stmts.push(d.prepare("UPDATE job_lines SET actual_hours = ?, updated_at = ? WHERE id = ?").bind(billedQuarters(h * 60, grace) / 4, t, l.id));
  }
  // A2-27: the lines on the bill, from the line editor (office with finance access only).
  const lineCount = Math.min(Number(str(form.get("line_count"))) || 0, 30);
  if (lineCount && canSeeFinances(me)) {
    const { types } = await pricedTypes(full0.client);
    const editable = full0.lines.filter((l) => l.type_key !== "callout");
    const kept = new Set<string>();
    let added = 0;
    for (let i = 0; i < lineCount; i++) {
      const key = str(form.get(`line_type_${i}`));
      if (!key) continue;
      const existing = editable.find((l) => l.id === str(form.get(`line_ref_${i}`)));
      const type = types.find((x) => x.key === key) ?? (existing?.type_key === key ? { key, label: existing.type_label, rate: existing.mode === "hours" ? existing.rate_eur : null } : null);
      if (!type) return go("error", `Line ${i + 1}: unknown job type.`);
      const description = str(form.get(`line_desc_${i}`)).slice(0, 500) || null;
      const wantQuote = str(form.get(`line_mode_${i}`)) === "quote" || type.rate === null;
      let row: { mode: "hours" | "quote"; rate: number | null; quote: number | null; actual: number | null };
      if (wantQuote) {
        const q = Number(str(form.get(`line_quote_${i}`)).replace(",", "."));
        if (!Number.isFinite(q) || q <= 0 || q > 100000) return go("error", `Line ${i + 1} (${type.label}): give the price.`);
        row = { mode: "quote", rate: null, quote: Math.round(q * 100) / 100, actual: null };
      } else {
        const h = Number(str(form.get(`line_hours_${i}`)).replace(",", "."));
        if (!Number.isFinite(h) || h <= 0 || h > 200) return go("error", `Line ${i + 1} (${type.label}): give the hours worked.`);
        // A line keeps its proposed rate unless its type changed; a new or retyped line takes this client's rate for the type.
        const rate = existing && existing.type_key === key && existing.mode === "hours" ? existing.rate_eur : type.rate;
        row = { mode: "hours", rate, quote: null, actual: billedQuarters(h * 60, grace) / 4 };
      }
      if (existing) {
        kept.add(existing.id);
        const estimate = row.mode === "hours" ? (existing.mode === "hours" ? existing.hours : row.actual) : existing.hours;
        stmts.push(
          d
            .prepare(
              `UPDATE job_lines SET sort_order = ?, type_key = ?, type_label = ?, description = ?, mode = ?, hours = ?, actual_hours = ?,
                 rate_eur = ?, quote_eur = ?, updated_at = ? WHERE id = ?`,
            )
            .bind(i + 1, key, type.label, description, row.mode, estimate, row.actual, row.rate, row.quote, t, existing.id),
        );
      } else {
        added++;
        stmts.push(
          d
            .prepare(
              `INSERT INTO job_lines (id, job_id, sort_order, type_key, type_label, description, mode, hours, actual_hours, rate_eur, quote_eur)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(ulid(), id, i + 1, key, type.label, description, row.mode, row.actual, row.actual, row.rate, row.quote),
        );
      }
    }
    const removed = editable.filter((l) => !kept.has(l.id));
    for (const l of removed) stmts.push(d.prepare("DELETE FROM job_lines WHERE id = ?").bind(l.id));
    if (added || removed.length) stmts.push(await auditStmt(me, "job", id, "bill_lines", { added, removed: removed.map((l) => l.type_label) }));
  }
  for (const m of await materials(id)) {
    const raw = str(form.get(`margin_${m.id}`));
    if (!raw) continue;
    const v = Number(raw.replace(",", "."));
    if (!Number.isFinite(v) || v < 0 || v > 500) return go("error", "Margins must be percentages.");
    stmts.push(d.prepare("UPDATE job_materials SET margin_pct = ?, updated_at = ? WHERE id = ?").bind(v, t, m.id));
  }
  if (stmts.length) await d.batch(stmts);
  if (action === "release_paid") return releasePaid(me, id, paidMethod, form.get("paid_receipt"), go);
  if (action !== "release") return go("ok", "Saved.");

  const full = (await loadJob(id, { forClient: false }))!;
  const b = bill(full, await materials(id));
  let credit = 0;
  const extra: D1PreparedStatement[] = [];
  if (full.job.use_credit && full.client.is_member && b.subtotal > 0) {
    const take = await takeStmt(full.client.id, b.subtotal, "deduction", { jobId: id, by: me.id, reason: `Applied to ${full.job.name}` });
    if (take.stmt) extra.push(take.stmt);
    credit = take.taken;
  }
  try {
    await transition({
      jobId: id,
      from: "Under review",
      to: "Completed",
      by: "office",
      user: me,
      set: { released_at: t, credit_applied_eur: credit },
      note: `Released: ${eurExact(b.subtotal)}${credit ? `, ${eurExact(credit)} from credit` : ""}`,
    });
  } catch (e) {
    if (e instanceof TransitionError) return go("error", e.message);
    throw e;
  }
  if (extra.length) await d.batch([...extra, await auditStmt(me, "credit", full.client.id, "apply", { job: id, amount: credit })]);
  // A2-29: a job paid in advance is settled by that payment; nothing is due.
  const prepaid = b.paidInAdvance ? b.prepaid : 0;
  const due = b.paidInAdvance ? 0 : Math.max(0, Math.round((b.subtotal - credit) * 100) / 100);
  // BR-54: nothing to pay, so the job is Completed straight away; no payment or receipt is asked for.
  if (!due) {
    await transition({
      jobId: id,
      from: "Completed",
      to: "Paid",
      by: "office",
      user: me,
      set: prepaid
        ? { paid_at: full.job.prepaid_at ?? t, paid_method: full.job.prepaid_method ?? "Paid in advance" }
        : { paid_at: t, paid_method: "Nothing to pay" },
      note: prepaid ? `Paid in advance (A2-29): ${eurExact(prepaid)}` : "Nothing to pay after credit (BR-54)",
    });
  }
  await notify({ kind: "client", userId: full.client.id }, {
    kind: "released",
    title: `${due ? "Your report and invoice" : "Your report"} — ${full.job.name}`,
    body: `The work on ${full.job.name} is done. ${prepaid ? `It was paid in advance (${eurExact(prepaid)}).` : `Total ${eurExact(b.subtotal)}${credit ? `, of which ${eurExact(credit)} came from your credit` : ""}.`} ${due ? `${eurExact(due)} to pay: use Pay now on the job page.` : "Nothing more to pay."}\n\nThe report and photos are on the job page.`,
    link: `/jobs/${id}`,
    jobId: id,
  });
  if (prepaid) return go("ok", `Released and marked paid: it was paid in advance (${eurExact(prepaid)}). Nothing was emailed to the client.`);
  return go("ok", due ? "Released to the client as an invoice." : "Released. Nothing to pay, so the job is completed.");
}

/**
 * A2-30: release a job the client has already paid for. The bill is shown to the
 * client as paid with the method recorded; no invoice and no Pay now. Credit is
 * not taken, since the client paid in full. A receipt PDF is optional here and
 * can be added later (A6-10).
 */
async function releasePaid(
  me: NonNullable<Awaited<ReturnType<typeof currentUser>>>,
  id: string,
  method: string,
  receipt: FormDataEntryValue | null,
  go: (k: "ok" | "error", m: string) => Promise<Response>,
) {
  const d = await db();
  const full = (await loadJob(id, { forClient: false }))!;
  const b = bill(full, await materials(id));
  let receiptId: string | null = null;
  if (receipt instanceof File && receipt.size) {
    const r = await storeJobFile({ file: receipt, ownerId: me.id, jobId: id, propertyId: full.job.property_id, allow: ["document"], clientVisible: true, caption: `Receipt ${full.job.name}` });
    if ("error" in r) return go("error", r.error);
    receiptId = r.id;
  }
  const t = now();
  try {
    await transition({
      jobId: id,
      from: "Under review",
      to: "Completed",
      by: "office",
      user: me,
      set: { released_at: t, credit_applied_eur: 0, use_credit: 0 },
      note: `Released: ${eurExact(b.subtotal)}, already paid`,
    });
    await transition({
      jobId: id,
      from: "Completed",
      to: "Paid",
      by: "office",
      user: me,
      set: receiptId ? { paid_at: t, paid_method: method, receipt_media_id: receiptId } : { paid_at: t, paid_method: method },
      note: `Already paid by ${method} (A2-30): ${eurExact(b.subtotal)}`,
    });
  } catch (e) {
    if (e instanceof TransitionError) return go("error", e.message);
    throw e;
  }
  if (receiptId) await d.batch(fileReceipt(d, full.job, receiptId, me.id));
  await notify({ kind: "client", userId: full.client.id }, {
    kind: "released",
    title: `Your report — ${full.job.name}`,
    body: `The work on ${full.job.name} is done. Total ${eurExact(b.subtotal)}, paid by ${method}: thank you. Nothing more to pay.${receiptId ? " The receipt is on the job page." : ""}\n\nThe report and photos are on the job page.`,
    link: `/jobs/${id}`,
    jobId: id,
  });
  return go("ok", `Released and marked paid by ${method} (${eurExact(b.subtotal)}). No invoice was sent; the client has the report.${receiptId ? "" : " Add the receipt under Paid when you have it."}`);
}

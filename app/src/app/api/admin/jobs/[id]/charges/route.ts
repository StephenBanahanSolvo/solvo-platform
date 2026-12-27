import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { auditStmt } from "@/lib/audit";
import { canSeeFinances, isOffice } from "@/lib/authz";
import { applyCharge, chargeRules, waiveCharge } from "@/lib/charges";
import { db, now } from "@/lib/db";
import { redirectTo, str } from "@/lib/http";
import { transition, TransitionError, CANCEL_REASONS, cancelSet } from "@/lib/jobs";
import { loadJob } from "@/lib/jobview";
import { notify } from "@/lib/notify";

export const dynamic = "force-dynamic";

/**
 * A2-08: on an existing job the office records no access on arrival (BR-27,
 * charged as a late cancellation), waives any charge (BR-30), or marks a
 * charge collected by hand.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  if (!me) return redirectTo("/login");
  if (!isOffice(me)) return redirectTo("/dashboard?denied=1");
  const { id } = await params;
  const form = await req.formData();
  const action = str(form.get("action"));
  const go = (k: "ok" | "error", m: string) => redirectTo(`/admin/jobs/${id}?${k}=${encodeURIComponent(m)}#charges`);
  const d = await db();

  if (action === "no_access") {
    const full = await loadJob(id, { forClient: false });
    if (!full || full.job.status !== "Confirmed") return go("error", "No access can only be recorded on a confirmed job.");
    try {
      await transition({
        jobId: id,
        from: "Confirmed",
        to: "Cancelled",
        by: "office",
        user: me,
        set: cancelSet(CANCEL_REASONS.noAccess, "office", me.id),
        note: "No access on arrival (BR-27)",
      });
    } catch (e) {
      if (e instanceof TransitionError) return go("error", e.message);
      throw e;
    }
    await notify({ kind: "technicians", jobId: id }, { kind: "cancelled", title: `Cancelled (no access) — ${full.job.name}`, body: `${full.job.name} was recorded as no access and cancelled.`, link: "/work", jobId: id });
    const r = await chargeRules();
    const amount = Math.round(((full.estimate * r.pct) / 100) * 100) / 100;
    if (amount > 0) {
      await applyCharge({ client: full.client, jobId: id, jobName: full.job.name, kind: "no_access", amount, by: me });
    }
    return go("ok", "Recorded as no access; the job is cancelled and the charge applied.");
  }

  if (!canSeeFinances(me)) return go("error", "You do not have access to money.");
  const chargeId = str(form.get("charge_id"));
  if (action === "waive") {
    const reason = str(form.get("reason")).slice(0, 300);
    if (!reason) return go("error", "Say why it is waived.");
    return (await waiveCharge(chargeId, me, reason)) ? go("ok", "Charge waived and the client told.") : go("error", "That charge cannot be waived.");
  }
  if (action === "collected") {
    const t = now();
    const r = await d.prepare("UPDATE charges SET status = 'collected', settled_at = ?, updated_at = ? WHERE id = ? AND status = 'due'").bind(t, t, chargeId).run();
    if (!r.meta.changes) return go("error", "That charge is not waiting to be collected.");
    await (await auditStmt(me, "charge", chargeId, "collected")).run();
    return go("ok", "Marked as collected.");
  }
  return go("error", "Unknown action.");
}

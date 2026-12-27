import { NextRequest } from "next/server";
import { PAYMENT_METHODS } from "@/lib/payment-methods";
import { auditStmt } from "@/lib/audit";
import { currentUser } from "@/lib/auth";
import { canSeeFinances } from "@/lib/authz";
import { db, now } from "@/lib/db";
import { redirectTo, str } from "@/lib/http";
import { storeJobFile } from "@/lib/jobfiles";
import { transition, TransitionError } from "@/lib/jobs";
import type { JobRow } from "@/lib/jobview";
import { fileReceipt } from "@/lib/receipt";
import { notify } from "@/lib/notify";


export const dynamic = "force-dynamic";

const METHODS = PAYMENT_METHODS;

/**
 * A6-10, X-09: payment arrived — record the method and attach the receipt PDF
 * (for Solvo, the recibo verde from ATGO). No invoicing integration. The
 * client is emailed (Section 4: "Payment received, receipt attached" — Yes).
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  if (!me) return redirectTo("/login");
  if (!canSeeFinances(me)) return redirectTo("/admin?error=" + encodeURIComponent("You do not have access to money."));
  const { id } = await params;
  const go = (k: "ok" | "error", m: string) => redirectTo(`/admin/jobs/${id}?${k}=${encodeURIComponent(m)}#paid`);
  const d = await db();
  const job = await d.prepare("SELECT * FROM jobs WHERE id = ?").bind(id).first<JobRow>();
  if (job && job.status === "Paid" && !job.receipt_media_id) {
    // A6-10: paid with Pay now (C14-10); the receipt follows.
    const form = await req.formData();
    const file = form.get("receipt");
    if (!(file instanceof File) || !file.size) return go("error", "Attach the receipt PDF.");
    const r = await storeJobFile({ file, ownerId: me.id, jobId: id, propertyId: job.property_id, allow: ["document"], clientVisible: true, caption: `Receipt ${job.name}` });
    if ("error" in r) return go("error", r.error);
    await d.batch([
      d.prepare("UPDATE jobs SET receipt_media_id = ?, updated_at = ? WHERE id = ? AND receipt_media_id IS NULL").bind(r.id, now(), id),
      await auditStmt(me, "job", id, "receipt:added", {}),
      ...fileReceipt(d, job, r.id, me.id),
    ]);
    await notify({ kind: "client", userId: job.user_id }, {
      kind: "paid",
      title: `Receipt — ${job.name}`,
      body: `The receipt for ${job.name} is on the job page.`,
      link: `/jobs/${id}`,
      jobId: id,
    });
    return go("ok", "Receipt added; the client has it.");
  }
  if (!job || job.status !== "Completed") return go("error", "Only a completed job can be marked paid.");
  const form = await req.formData();
  const method = str(form.get("method"));
  if (!METHODS.includes(method)) return go("error", "Pick how it was paid.");
  const file = form.get("receipt");
  if (!(file instanceof File) || !file.size) return go("error", "Attach the receipt PDF.");
  const r = await storeJobFile({ file, ownerId: me.id, jobId: id, propertyId: job.property_id, allow: ["document"], clientVisible: true, caption: `Receipt ${job.name}` });
  if ("error" in r) return go("error", r.error);
  try {
    await transition({ jobId: id, from: "Completed", to: "Paid", by: "office", user: me, set: { paid_at: now(), paid_method: method, receipt_media_id: r.id }, note: `Paid by ${method}` });
  } catch (e) {
    if (e instanceof TransitionError) return go("error", e.message);
    throw e;
  }
  await d.batch(fileReceipt(d, job, r.id, me.id));
  await notify({ kind: "client", userId: job.user_id }, {
    kind: "paid",
    title: `Payment received — ${job.name}`,
    body: `Thank you. We have received your payment for ${job.name}. The receipt is on the job page.`,
    link: `/jobs/${id}`,
    jobId: id,
  });
  return go("ok", "Marked paid; the client has the receipt.");
}

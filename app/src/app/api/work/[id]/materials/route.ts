import { NextRequest } from "next/server";
import { auditStmt } from "@/lib/audit";
import { db, setting, ulid } from "@/lib/db";
import { redirectTo, str } from "@/lib/http";
import { storeJobFile } from "@/lib/jobfiles";
import { staffJob } from "@/lib/workjob";

export const dynamic = "force-dynamic";

/**
 * A6-06/A6-07: one-off materials, each at cost plus margin (BR-35, default
 * from settings, editable per line), with an optional receipt photo that the
 * client does not see.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await staffJob(id);
  if (!ctx) return redirectTo("/work");
  const { user, job } = ctx;
  const back = str(req.headers.get("referer") ?? "").includes("/admin/") ? `/admin/jobs/${id}` : `/work/${id}`;
  const go = (k: "ok" | "error", m: string) => redirectTo(`${back}?${k}=${encodeURIComponent(m)}#materials`);
  if (!["In progress", "Under review"].includes(job.status)) return go("error", "Materials are added while the job is in progress or being checked.");
  const form = await req.formData();
  const d = await db();

  if (str(form.get("action")) === "remove") {
    const mid = str(form.get("material_id"));
    await d.batch([
      d.prepare("DELETE FROM job_materials WHERE id = ? AND job_id = ?").bind(mid, id),
      await auditStmt(user, "job", id, "material:remove", { material: mid }),
    ]);
    return go("ok", "Removed.");
  }

  const description = str(form.get("description")).slice(0, 200);
  const qty = Number(str(form.get("quantity")).replace(",", ".") || "1");
  const cost = Number(str(form.get("unit_cost")).replace(",", "."));
  const defaultMargin = await setting<number>("materials_margin_pct", 15);
  const marginRaw = str(form.get("margin"));
  const margin = marginRaw === "" ? defaultMargin : Number(marginRaw.replace(",", "."));
  if (!description) return go("error", "Say what the material is.");
  if (!Number.isFinite(qty) || qty <= 0 || qty > 10000) return go("error", "Quantity must be a positive number.");
  if (!Number.isFinite(cost) || cost < 0 || cost > 100000) return go("error", "Give the cost in euros.");
  if (!Number.isFinite(margin) || margin < 0 || margin > 500) return go("error", "Margin must be a percentage.");

  let receipt: string | null = null;
  const file = form.get("receipt");
  if (file instanceof File && file.size) {
    const r = await storeJobFile({ file, ownerId: user.id, jobId: id, propertyId: job.property_id, allow: ["photo", "document"], clientVisible: false, caption: `Receipt: ${description}` });
    if ("error" in r) return go("error", r.error);
    receipt = r.id;
  }
  const mid = ulid();
  await d.batch([
    d
      .prepare("INSERT INTO job_materials (id, job_id, description, quantity, unit_cost_eur, margin_pct, receipt_media_id, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(mid, id, description, qty, cost, margin, receipt, user.id),
    await auditStmt(user, "job", id, "material:add", { description, qty, cost, margin }),
  ]);
  return go("ok", "Material added.");
}

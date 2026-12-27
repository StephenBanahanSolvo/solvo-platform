import { NextRequest } from "next/server";
import { audit } from "@/lib/audit";
import { currentUser } from "@/lib/auth";
import { isOffice } from "@/lib/authz";
import { db, now, ulid } from "@/lib/db";
import { isUploadType } from "@/lib/doc-types";
import { redirectTo, str } from "@/lib/http";

export const dynamic = "force-dynamic";

/** A13-01: add, edit, show, hide or delete a service (Owner and Office). */
export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");
  if (!isOffice(user)) return redirectTo("/dashboard?denied=1");
  const form = await req.formData();
  const action = str(form.get("action"));
  const id = str(form.get("id"));
  const go = (k: "ok" | "error", m: string) => redirectTo(`/admin/services?${k}=${encodeURIComponent(m)}`);
  const d = await db();
  const t = now();

  if (action === "create" || action === "edit") {
    const title = str(form.get("title")).slice(0, 120);
    if (!title) return go("error", "Give the service a title.");
    const p = str(form.get("price_eur"));
    const price = p === "" ? null : Math.round(Number(p) * 100) / 100;
    if (price !== null && (!Number.isFinite(price) || price < 0)) return go("error", "The price must be a number.");
    const vals = [
      title,
      str(form.get("description")).slice(0, 2000) || null,
      str(form.get("included")).slice(0, 2000) || null,
      str(form.get("details")).replace(/\r\n/g, "\n").slice(0, 20000) || null,
      price,
      form.get("price_from") ? 1 : 0,
      form.get("needs_visit") ? 1 : 0,
      Number(str(form.get("sort_order"))) || 0,
      str(form.get("upload_prompt")).slice(0, 500) || null,
      form.get("upload_required") ? 1 : 0,
      isUploadType(str(form.get("upload_type"))) ? str(form.get("upload_type")) : "other",
    ];
    if (action === "create") {
      const nid = ulid();
      await d
        .prepare("INSERT INTO services (id, title, description, included, details, price_eur, price_from, needs_visit, sort_order, upload_prompt, upload_required, upload_type, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)")
        .bind(nid, ...vals)
        .run();
      await audit(user, "service", nid, "create", { title, price });
      return go("ok", "Added. It is hidden until you show it.");
    }
    const r = await d
      .prepare("UPDATE services SET title = ?, description = ?, included = ?, details = ?, price_eur = ?, price_from = ?, needs_visit = ?, sort_order = ?, upload_prompt = ?, upload_required = ?, upload_type = ?, updated_at = ? WHERE id = ?")
      .bind(...vals, t, id)
      .run();
    if (!r.meta.changes) return go("error", "Unknown service.");
    await audit(user, "service", id, "edit", { title, price });
    return go("ok", "Saved.");
  }
  if (action === "show" || action === "hide") {
    await d.prepare("UPDATE services SET active = ?, updated_at = ? WHERE id = ?").bind(action === "show" ? 1 : 0, t, id).run();
    await audit(user, "service", id, action);
    return go("ok", action === "show" ? "Shown on the site." : "Hidden.");
  }
  if (action === "delete") {
    // jobs.service_id is ON DELETE SET NULL: past jobs keep their lines and note.
    await d.prepare("DELETE FROM services WHERE id = ?").bind(id).run();
    await audit(user, "service", id, "delete");
    return go("ok", "Deleted.");
  }
  return go("error", "Unknown action.");
}

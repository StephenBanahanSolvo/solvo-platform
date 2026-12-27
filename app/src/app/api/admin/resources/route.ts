import { NextRequest } from "next/server";
import { audit } from "@/lib/audit";
import { currentUser } from "@/lib/auth";
import { isOffice } from "@/lib/authz";
import { db, now } from "@/lib/db";
import { deleteMedia } from "@/lib/documents";
import { redirectTo, str } from "@/lib/http";

export const dynamic = "force-dynamic";

/** A12-01: publish, hide, edit or delete a library item (Owner and Office). */
export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");
  if (!isOffice(user)) return redirectTo("/dashboard?denied=1");
  const form = await req.formData();
  const id = str(form.get("id"));
  const action = str(form.get("action"));
  const go = (k: "ok" | "error", m: string) => redirectTo(`/admin/resources?${k}=${encodeURIComponent(m)}`);
  const d = await db();
  const r = await d.prepare("SELECT id, media_id FROM resources WHERE id = ?").bind(id).first<{ id: string; media_id: string | null }>();
  if (!r) return go("error", "Unknown item.");
  const t = now();
  if (action === "publish" || action === "hide") {
    if (action === "publish" && !r.media_id) return go("error", "Upload a file before publishing.");
    await d.prepare("UPDATE resources SET published = ?, updated_at = ? WHERE id = ?").bind(action === "publish" ? 1 : 0, t, id).run();
    await audit(user, "resource", id, action);
    return go("ok", action === "publish" ? "Published." : "Hidden.");
  }
  if (action === "edit") {
    const title = str(form.get("title")).slice(0, 200);
    if (!title) return go("error", "The title cannot be empty.");
    await d.batch([
      d
        .prepare("UPDATE resources SET title = ?, description = ?, category = ?, sort_order = ?, updated_at = ? WHERE id = ?")
        .bind(title, str(form.get("description")).slice(0, 1000) || null, str(form.get("category")).slice(0, 60) || null, Number(str(form.get("sort_order"))) || 0, t, id),
      // Saved links show the library item's current title (C21-03).
      d.prepare("UPDATE documents SET title = ?, updated_at = ? WHERE resource_id = ?").bind(title, t, id),
    ]);
    return go("ok", "Saved.");
  }
  if (action === "delete") {
    await d.prepare("DELETE FROM resources WHERE id = ?").bind(id).run();
    if (r.media_id) await deleteMedia([r.media_id]);
    await audit(user, "resource", id, "delete");
    return go("ok", "Deleted.");
  }
  return go("error", "Unknown action.");
}

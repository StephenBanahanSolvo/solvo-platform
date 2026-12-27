import { NextRequest } from "next/server";
import { db, now, env } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { redirectTo, str } from "@/lib/http";

export const dynamic = "force-dynamic";

/**
 * Delete a photo/video outright, move it to another section, or caption it.
 * A6-11: clients caption only their own items; Important items cannot be deleted.
 */
export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");

  const form = await req.formData();
  const action = str(form.get("action"));
  const mediaId = str(form.get("media_id"));

  const d = await db();
  const row = await d
    .prepare("SELECT id, r2_key, owner_user_id, property_id, job_id, important FROM media WHERE id = ?")
    .bind(mediaId)
    .first<{
      id: string;
      r2_key: string;
      owner_user_id: string | null;
      property_id: string | null;
      job_id: string | null;
      important: number;
    }>();

  // Admins can look, but only the owner may delete or move their own media.
  if (!row || row.owner_user_id !== user.id) return redirectTo("/house");
  const back = safeBack(str(form.get("back")));

  if (action === "caption") {
    await d
      .prepare("UPDATE media SET caption = ?, updated_at = ? WHERE id = ?")
      .bind(str(form.get("caption")).slice(0, 300) || null, now(), mediaId)
      .run();
    return redirectTo(back + (back.includes("?") ? "&" : "?") + "saved=1");
  }

  if (action === "delete") {
    if (row.important)
      return redirectTo("/house?saved=1&note=" + encodeURIComponent("That item is marked Important by Solvo, so it cannot be deleted."));
    // Object first: a row with no object is a visible gap, whereas an object
    // with no row is unreachable rubbish that still costs storage.
    try {
      const e = await env();
      await e.MEDIA.delete(row.r2_key);
    } catch {
      // Already gone is fine; the row still goes.
    }
    await d.prepare("DELETE FROM media WHERE id = ?").bind(mediaId).run();
    return redirectTo("/house?saved=1&note=" + encodeURIComponent("Photo deleted."));
  }

  if (action === "move") {
    const sectionId = str(form.get("section_id"));
    if (!sectionId) {
      await d
        .prepare("UPDATE media SET section_id = NULL, updated_at = ? WHERE id = ?")
        .bind(now(), mediaId)
        .run();
      return redirectTo("/house?saved=1");
    }
    const section = await d
      .prepare(
        `SELECT s.id FROM sections s
           JOIN properties p ON p.id = s.property_id
          WHERE s.id = ? AND p.user_id = ?`,
      )
      .bind(sectionId, user.id)
      .first<{ id: string }>();
    if (!section) return redirectTo("/house");

    await d
      .prepare("UPDATE media SET section_id = ?, updated_at = ? WHERE id = ?")
      .bind(sectionId, now(), mediaId)
      .run();
    return redirectTo("/house?saved=1");
  }

  return redirectTo("/house");
}

/** Only an in-app client page may be returned to. */
function safeBack(v: string): string {
  return /^\/(house|jobs\/[A-Za-z0-9]+|gallery)(\?[^#]*)?$/.test(v) ? v : "/house";
}

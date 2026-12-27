import { NextRequest } from "next/server";
import { db, ulid, now } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { formError, redirectTo, str } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Create, rename or remove a section of the house. */
export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");

  const form = await req.formData();
  const action = str(form.get("action"));

  const d = await db();
  const prop = await d
    .prepare("SELECT id FROM properties WHERE user_id = ? ORDER BY created_at LIMIT 1")
    .bind(user.id)
    .first<{ id: string }>();
  if (!prop) return redirectTo("/dashboard");

  if (action === "create") {
    const name = str(form.get("name"));
    if (!name) return formError("/house", "Give the section a name.");

    const maxRow = await d
      .prepare("SELECT COALESCE(MAX(sort_order), 0) AS n FROM sections WHERE property_id = ?")
      .bind(prop.id)
      .first<{ n: number }>();

    const newId = ulid();
    await d
      .prepare(
        "INSERT INTO sections (id, property_id, name, notes, sort_order) VALUES (?, ?, ?, ?, ?)",
      )
      .bind(newId, prop.id, name, str(form.get("notes")) || null, (maxRow?.n ?? 0) + 1)
      .run();

    return redirectTo(`/house?saved=1&open=${newId}#area-${newId}`);
  }

  const sectionId = str(form.get("section_id"));
  // Ownership is checked through the property, never from the form.
  const section = await d
    .prepare("SELECT id FROM sections WHERE id = ? AND property_id = ?")
    .bind(sectionId, prop.id)
    .first<{ id: string }>();
  if (!section) return redirectTo("/house");

  if (action === "update") {
    const name = str(form.get("name"));
    if (!name) return formError("/house", "A section needs a name.");
    await d
      .prepare("UPDATE sections SET name = ?, notes = ?, updated_at = ? WHERE id = ?")
      .bind(name, str(form.get("notes")) || null, now(), sectionId)
      .run();
    return redirectTo(`/house?saved=1&open=${sectionId}#area-${sectionId}`);
  }

  if (action === "delete") {
    // The media survives: section_id is ON DELETE SET NULL, so photos drop
    // back to Unsorted rather than disappearing with the room.
    await d.prepare("DELETE FROM sections WHERE id = ?").bind(sectionId).run();
    return redirectTo(
      "/house?saved=1&note=" +
        encodeURIComponent("Section removed. Its photos are now unsorted."),
    );
  }

  return redirectTo("/house");
}

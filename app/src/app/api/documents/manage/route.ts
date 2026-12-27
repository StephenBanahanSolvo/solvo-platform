import { NextRequest } from "next/server";
import { audit } from "@/lib/audit";
import { currentUser } from "@/lib/auth";
import { isOffice, isStaff } from "@/lib/authz";
import { db, now, ulid } from "@/lib/db";
import { deleteMedia, isUploadType } from "@/lib/documents";
import { redirectTo, str } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Only in-app pages that show documents; never an open redirect. */
function safeBack(v: string): string {
  const [path] = v.split(/[?#]/);
  if (
    path === "/gallery" ||
    path === "/resources" ||
    /^\/jobs\/[A-Za-z0-9]+(\/edit)?$/.test(path) ||
    /^\/admin\/users\/[A-Za-z0-9]+$/.test(path) ||
    /^\/admin\/jobs\/[A-Za-z0-9]+$/.test(path)
  )
    return path;
  return "/gallery";
}

const with_ = (back: string, k: "ok" | "error", msg: string) => {
  const tab = back === "/gallery" ? "tab=documents&" : "";
  return `${back}?${tab}${k}=${encodeURIComponent(msg)}#documents`;
};

/**
 * C10-07/08, A4-12, A6-11, C21-03: act on one document.
 *
 *  - save_resource: any signed-in account saves a published library item (a link)
 *  - caption, delete: clients on documents they added themselves; delete
 *    is refused while Important. Saved resources can always be removed.
 *  - visible, important, unimportant, link_job, caption, delete: Owner or Office.
 *    Unflagging Important is written to the audit log.
 */
export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");
  const form = await req.formData();
  const action = str(form.get("action"));
  const back = safeBack(str(form.get("back")));
  const d = await db();
  const t = now();

  if (action === "save_resource") {
    const rid = str(form.get("resource_id"));
    const r = await d.prepare("SELECT id, title FROM resources WHERE id = ? AND published = 1").bind(rid).first<{ id: string; title: string }>();
    if (!r) return redirectTo(with_(back, "error", "That item is no longer in the library."));
    await d
      .prepare(
        `INSERT OR IGNORE INTO documents (id, user_id, type, title, resource_id, added_by, added_by_staff)
         VALUES (?, ?, 'resource', ?, ?, ?, 0)`,
      )
      .bind(ulid(), user.id, r.title, r.id, user.id)
      .run();
    return redirectTo(with_(back, "ok", "Saved to your documents."));
  }

  if (action === "add_link") {
    // C10-09: staff only; a link uses none of the client's allowance.
    if (!isOffice(user)) return redirectTo(with_(back, "error", "Only the office can add links."));
    const forUser = str(form.get("for_user"));
    const url = httpsUrl(str(form.get("url")));
    const title = str(form.get("title")).slice(0, 200);
    if (!url) return redirectTo(with_(back, "error", "The web address must start with https://."));
    if (!title) return redirectTo(with_(back, "error", "Give the link a title."));
    const client = await d.prepare("SELECT id FROM users WHERE id = ?").bind(forUser).first();
    if (!client) return redirectTo(with_(back, "error", "Unknown client."));
    let jobId: string | null = str(form.get("job_id")) || null;
    let propertyId: string | null = null;
    if (jobId) {
      const j = await d.prepare("SELECT id, property_id FROM jobs WHERE id = ? AND user_id = ?").bind(jobId, forUser).first<{ id: string; property_id: string | null }>();
      if (!j) jobId = null;
      else propertyId = j.property_id;
    }
    if (!propertyId)
      propertyId = (await d.prepare("SELECT id FROM properties WHERE user_id = ? ORDER BY created_at LIMIT 1").bind(forUser).first<{ id: string }>())?.id ?? null;
    let type = str(form.get("type"));
    if (!isUploadType(type)) type = "other";
    const id = ulid();
    await d
      .prepare(
        `INSERT INTO documents (id, user_id, property_id, job_id, type, title, caption, client_visible, url, added_by, added_by_staff)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      )
      .bind(id, forUser, propertyId, jobId, type, title, str(form.get("caption")).slice(0, 300) || null, form.get("hidden") ? 0 : 1, url, user.id)
      .run();
    await audit(user, "user", forUser, "document:link", { document: id });
    return redirectTo(with_(back, "ok", "Link added."));
  }

  const doc = await d
    .prepare("SELECT id, user_id, added_by, important, resource_id FROM documents WHERE id = ?")
    .bind(str(form.get("document_id")))
    .first<{ id: string; user_id: string; added_by: string | null; important: number; resource_id: string | null }>();
  if (!doc) return redirectTo(with_(back, "error", "Unknown document."));
  const office = isOffice(user);
  const own = doc.user_id === user.id && (doc.added_by === user.id || !!doc.resource_id) && !isStaff(user);
  if (!office && !own) return redirectTo(with_(back, "error", "Only the office can change that document."));

  if (action === "caption") {
    await d.prepare("UPDATE documents SET caption = ?, updated_at = ? WHERE id = ?").bind(str(form.get("caption")).slice(0, 300) || null, t, doc.id).run();
    return redirectTo(with_(back, "ok", "Saved."));
  }
  if (action === "delete") {
    if (doc.important && !doc.resource_id)
      return redirectTo(with_(back, "error", "This document is marked Important and cannot be deleted."));
    const { results } = await d.prepare("SELECT media_id FROM document_versions WHERE document_id = ?").bind(doc.id).all<{ media_id: string }>();
    await d.prepare("DELETE FROM documents WHERE id = ?").bind(doc.id).run();
    await deleteMedia((results ?? []).map((r) => r.media_id));
    if (office) await audit(user, "user", doc.user_id, "document:delete", { document: doc.id });
    return redirectTo(with_(back, "ok", doc.resource_id ? "Removed from your documents." : "Document deleted."));
  }

  if (!office) return redirectTo(with_(back, "error", "Only the office can change that document."));
  if (action === "visible") {
    await d.prepare("UPDATE documents SET client_visible = 1 - client_visible, updated_at = ? WHERE id = ?").bind(t, doc.id).run();
    await audit(user, "user", doc.user_id, "document:visibility", { document: doc.id });
  } else if (action === "important") {
    await d.prepare("UPDATE documents SET important = 1, updated_at = ? WHERE id = ?").bind(t, doc.id).run();
    await audit(user, "user", doc.user_id, "document:important", { document: doc.id });
  } else if (action === "unimportant") {
    await d.prepare("UPDATE documents SET important = 0, updated_at = ? WHERE id = ?").bind(t, doc.id).run();
    await audit(user, "user", doc.user_id, "document:unimportant", { document: doc.id });
  } else if (action === "link_job") {
    const jobId = str(form.get("job_id")) || null;
    if (jobId) {
      const j = await d.prepare("SELECT id FROM jobs WHERE id = ? AND user_id = ?").bind(jobId, doc.user_id).first();
      if (!j) return redirectTo(with_(back, "error", "That job is not this client's."));
    }
    await d.prepare("UPDATE documents SET job_id = ?, updated_at = ? WHERE id = ?").bind(jobId, t, doc.id).run();
  } else if (action === "set_url") {
    const url = httpsUrl(str(form.get("url")));
    if (!url) return redirectTo(with_(back, "error", "The web address must start with https://."));
    await d.prepare("UPDATE documents SET url = ?, updated_at = ? WHERE id = ? AND url IS NOT NULL").bind(url, t, doc.id).run();
  } else if (action === "type") {
    const type = str(form.get("type"));
    if (isUploadType(type) && !doc.resource_id)
      await d.prepare("UPDATE documents SET type = ?, updated_at = ? WHERE id = ?").bind(type, t, doc.id).run();
  }
  return redirectTo(with_(back, "ok", "Saved."));
}

/** C10-09: a well-formed https address, or null. */
function httpsUrl(v: string): string | null {
  if (!v || v.length > 2000) return null;
  try {
    const u = new URL(v.trim());
    return u.protocol === "https:" && u.hostname ? u.toString() : null;
  } catch {
    return null;
  }
}

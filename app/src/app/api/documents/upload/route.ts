import { NextRequest, NextResponse } from "next/server";
import { audit } from "@/lib/audit";
import { currentUser } from "@/lib/auth";
import { isOffice, isStaff } from "@/lib/authz";
import { db, env, now, ulid } from "@/lib/db";
import { classifyDocument, deleteMedia, documentMaxBytes, isUploadType } from "@/lib/documents";
import { allowance, overAllowanceMessage } from "@/lib/storage";
import { peek } from "@/lib/stream";

export const dynamic = "force-dynamic";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const h = (req: NextRequest, k: string) => {
  const v = req.headers.get(k);
  if (!v) return "";
  try {
    return decodeURIComponent(v).trim();
  } catch {
    return "";
  }
};

/**
 * C10-07, A4-12, A2-14, A12-01: one document file, streamed to R2 like
 * /api/media/upload (fields as headers, body is the file).
 *
 *   x-target: "document" (default) or "resource"
 *   x-document-id: add a new version to this document instead of a new one
 *   x-for-user: staff only, the client the document is for
 *   x-type, x-title, x-job-id, x-visible ("0" = internal), x-file-name
 *   x-resource-id: replace a library item's file; without it, x-title,
 *     x-description and x-category create a hidden library item
 *
 * Clients add documents to their own record, new versions of their own
 * documents and of floor plans; they count against the allowance (BR-21).
 * Owner and Office add documents for any client, which never count, and
 * manage the library. Technicians handle no documents (A9-01).
 */
export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return fail("Not signed in.", 401);
  const staff = isStaff(user);
  if (staff && !isOffice(user)) return fail("Documents are handled by the office.", 403);

  const declared = Number(req.headers.get("content-length") ?? "0");
  const max = await documentMaxBytes();
  if (!declared) return fail("Empty file.", 400);
  if (declared > max) return fail(`That file is too large (${Math.round(max / 1024 / 1024)} MB limit).`, 413);

  const fileName = h(req, "x-file-name") || "document";
  const d = await db();
  const target = h(req, "x-target") === "resource" ? "resource" : "document";

  let ownerUserId: string | null = null; // whose record (documents only)
  let propertyId: string | null = null;
  let jobId: string | null = null;
  let docId = h(req, "x-document-id") || null;
  let resourceId = h(req, "x-resource-id") || null;
  let type = h(req, "x-type");
  const title = h(req, "x-title").slice(0, 200);

  if (target === "resource") {
    if (!isOffice(user)) return fail("Only the office manages the library.", 403);
    if (resourceId) {
      const r = await d.prepare("SELECT id FROM resources WHERE id = ?").bind(resourceId).first();
      if (!r) return fail("Unknown library item.", 404);
    } else if (!title) return fail("Give the item a title.", 400);
  } else if (docId) {
    const doc = await d
      .prepare("SELECT id, user_id, property_id, type, added_by, resource_id FROM documents WHERE id = ?")
      .bind(docId)
      .first<{ id: string; user_id: string; property_id: string | null; type: string; added_by: string | null; resource_id: string | null }>();
    if (!doc || doc.resource_id) return fail("Unknown document.", 404);
    if (!staff && (doc.user_id !== user.id || (doc.added_by !== user.id && doc.type !== "floor_plan")))
      return fail("You can add versions to your own documents and to floor plans.", 403);
    ownerUserId = doc.user_id;
    propertyId = doc.property_id;
  } else {
    ownerUserId = staff ? h(req, "x-for-user") : user.id;
    if (!ownerUserId) return fail("Choose the client.", 400);
    if (!isUploadType(type)) type = "other";
    jobId = h(req, "x-job-id") || null;
    if (jobId) {
      const job = await d
        .prepare("SELECT property_id FROM jobs WHERE id = ? AND user_id = ?")
        .bind(jobId, ownerUserId)
        .first<{ property_id: string | null }>();
      if (!job) return fail("Unknown job.", 404);
      propertyId = job.property_id;
    }
    if (!propertyId) {
      const p = await d
        .prepare("SELECT id FROM properties WHERE user_id = ? ORDER BY created_at LIMIT 1")
        .bind(ownerUserId)
        .first<{ id: string }>();
      propertyId = p?.id ?? null;
    }
    // A client's own files must sit under a property so the allowance sees them.
    if (!staff && !propertyId) return fail("Add your house first, under My house.", 409);
  }

  // BR-21: a client's own uploads count; staff uploads never do.
  if (!staff) {
    const a = await allowance(user.id);
    if (a.used + declared > a.quota) return fail(overAllowanceMessage(a.member), 507);
  }

  if (!req.body) return fail("Empty file.", 400);
  const { head, rest } = await peek(req.body, 8);
  const mime = classifyDocument(req.headers.get("content-type") ?? "", fileName, head);
  if (!mime) return fail("Documents can be PDF, images, Word, Excel or DXF and DWG drawings.", 415);

  const mediaId = ulid();
  const safeName = fileName.replace(/[^A-Za-z0-9._-]/g, "_").slice(-80);
  const key = target === "resource" ? `lib/${mediaId}-${safeName}` : `u/${ownerUserId}/d/${mediaId}-${safeName}`;
  const t = now();

  // Row first, in 'pending', as for every other upload. The file name is kept
  // in caption so /m/[id] can give a download its real name.
  await d
    .prepare(
      `INSERT INTO media (id, owner_user_id, property_id, r2_key, kind, mime, caption, client_visible, upload_state)
       VALUES (?, ?, ?, ?, 'document', ?, ?, 1, 'pending')`,
    )
    .bind(mediaId, user.id, target === "resource" ? null : propertyId, key, mime, fileName.slice(0, 200))
    .run();

  try {
    const e = await env();
    const fixed = new FixedLengthStream(declared);
    void rest.pipeTo(fixed.writable);
    const obj = await e.MEDIA.put(key, fixed.readable, { httpMetadata: { contentType: mime } });
    await d
      .prepare("UPDATE media SET upload_state = 'complete', bytes = ?, completed_at = ?, updated_at = ? WHERE id = ?")
      .bind(obj?.size ?? declared, t, t, mediaId)
      .run();
  } catch (err) {
    await d.prepare("UPDATE media SET upload_state = 'failed', updated_at = ? WHERE id = ?").bind(now(), mediaId).run();
    return fail(`Upload failed: ${String((err as Error).message || err)}`, 500);
  }

  if (target === "resource") {
    if (resourceId) {
      const old = await d.prepare("SELECT media_id FROM resources WHERE id = ?").bind(resourceId).first<{ media_id: string | null }>();
      await d.prepare("UPDATE resources SET media_id = ?, updated_at = ? WHERE id = ?").bind(mediaId, t, resourceId).run();
      // C21-03: saved links follow the item, so the old file has no reader left.
      if (old?.media_id) await deleteMedia([old.media_id]);
    } else {
      resourceId = ulid();
      await d
        .prepare(
          `INSERT INTO resources (id, title, description, category, media_id, published, created_by)
           VALUES (?, ?, ?, ?, ?, 0, ?)`,
        )
        .bind(resourceId, title, h(req, "x-description").slice(0, 1000) || null, h(req, "x-category").slice(0, 60) || null, mediaId, user.id)
        .run();
    }
    await audit(user, "resource", resourceId, "file", { media: mediaId });
    return NextResponse.json({ id: resourceId, media_id: mediaId });
  }

  if (docId) {
    await d.batch([
      d.prepare(
        `INSERT INTO document_versions (id, document_id, media_id, version, added_by)
         VALUES (?, ?, ?, (SELECT COALESCE(MAX(version), 0) + 1 FROM document_versions WHERE document_id = ?), ?)`,
      ).bind(ulid(), docId, mediaId, docId, user.id),
      d.prepare("UPDATE documents SET updated_at = ? WHERE id = ?").bind(t, docId),
    ]);
  } else {
    docId = ulid();
    // A2-14: a quote attached to a job stays internal until the proposal goes out.
    const hidden = staff && h(req, "x-visible") === "0";
    await d.batch([
      d.prepare(
        `INSERT INTO documents (id, user_id, property_id, job_id, type, title, client_visible, added_by, added_by_staff)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(docId, ownerUserId, propertyId, jobId, type, title || fileName.replace(/\.[^.]+$/, "").slice(0, 200), hidden ? 0 : 1, user.id, staff ? 1 : 0),
      d.prepare("INSERT INTO document_versions (id, document_id, media_id, version, added_by) VALUES (?, ?, ?, 1, ?)").bind(ulid(), docId, mediaId, user.id),
    ]);
  }
  if (staff) await audit(user, "user", ownerUserId!, "document:add", { document: docId, media: mediaId });
  return NextResponse.json({ id: docId, media_id: mediaId });
}

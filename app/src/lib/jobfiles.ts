import { classifyAttachment, looksLikePdf } from "./attachment-types";
import { db, env, now, ulid } from "./db";

export const MAX_JOB_FILE = 20 * 1024 * 1024;

/**
 * Store one file posted in a multipart form against a job: a material's
 * receipt photo (A6-06) or the paid receipt PDF (A6-10, X-09). Buffered —
 * these are small — and written row-first like every other upload, so an
 * object in R2 never exists without its row.
 */
export async function storeJobFile(opts: {
  file: File;
  ownerId: string;
  jobId: string;
  propertyId: string | null;
  allow: ("photo" | "document")[];
  clientVisible: boolean;
  caption?: string;
}): Promise<{ id: string } | { error: string }> {
  const { file } = opts;
  if (!file.size) return { error: "The file is empty." };
  if (file.size > MAX_JOB_FILE) return { error: "That file is over 20 MB." };
  const c = classifyAttachment(file.type, file.name);
  if (!c || !opts.allow.includes(c.kind as "photo" | "document"))
    return { error: opts.allow.includes("document") ? "Upload the receipt as a PDF." : "Upload a photo." };
  const buf = new Uint8Array(await file.arrayBuffer());
  if (c.kind === "document" && !looksLikePdf(buf.subarray(0, 5))) return { error: "That file is not a real PDF." };

  const d = await db();
  const id = ulid();
  const safe = file.name.replace(/[^A-Za-z0-9._-]/g, "_").slice(-80) || "file";
  const key = `j/${opts.jobId}/${id}-${safe}`;
  await d
    .prepare(
      `INSERT INTO media (id, owner_user_id, property_id, job_id, r2_key, kind, mime, bytes, caption, client_visible, upload_state)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
    )
    .bind(id, opts.ownerId, opts.propertyId, opts.jobId, key, c.kind, c.mime, buf.byteLength, opts.caption ?? file.name, opts.clientVisible ? 1 : 0)
    .run();
  const e = await env();
  await e.MEDIA.put(key, buf, { httpMetadata: { contentType: c.mime } });
  await d.prepare("UPDATE media SET upload_state = 'complete', completed_at = ?, updated_at = ? WHERE id = ?").bind(now(), now(), id).run();
  return { id };
}

export const MAX_ENQUIRY_FILE = 25 * 1024 * 1024;

/**
 * C6-05: a photo or short video sent with an enquiry. The sender has no
 * account, so the row has no owner; only the office can open it (/m checks).
 */
export async function storeEnquiryFile(enquiryId: string, file: File): Promise<{ id: string } | { error: string }> {
  if (file.size > MAX_ENQUIRY_FILE) return { error: "over 25 MB — send a shorter video or a photo" };
  const c = classifyAttachment(file.type, file.name);
  if (!c || (c.kind !== "photo" && c.kind !== "video")) return { error: "only photos and videos can be attached" };
  const buf = new Uint8Array(await file.arrayBuffer());
  const d = await db();
  const id = ulid();
  const key = `e/${enquiryId}/${id}-${file.name.replace(/[^A-Za-z0-9._-]/g, "_").slice(-80) || "file"}`;
  await d
    .prepare("INSERT INTO media (id, owner_user_id, enquiry_id, r2_key, kind, mime, bytes, caption, upload_state) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, 'pending')")
    .bind(id, enquiryId, key, c.kind, c.mime, buf.byteLength, file.name)
    .run();
  const e = await env();
  await e.MEDIA.put(key, buf, { httpMetadata: { contentType: c.mime } });
  await d.prepare("UPDATE media SET upload_state = 'complete', completed_at = ?, updated_at = ? WHERE id = ?").bind(now(), now(), id).run();
  return { id };
}

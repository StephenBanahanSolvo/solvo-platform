import { ulid } from "./db";
import type { JobRow } from "./jobview";

/** A6-10, C17: the receipt is always filed in the client's Documents. */
export function fileReceipt(d: D1Database, job: JobRow, mediaId: string, by: string): D1PreparedStatement[] {
  const docId = ulid();
  return [
    d
      .prepare(
        `INSERT INTO documents (id, user_id, property_id, job_id, type, title, client_visible, added_by, added_by_staff)
         VALUES (?, ?, ?, ?, 'other', ?, 1, ?, 1)`,
      )
      .bind(docId, job.user_id, job.property_id, job.id, `Receipt ${job.name}`, by),
    d.prepare("INSERT INTO document_versions (id, document_id, media_id, version, added_by) VALUES (?, ?, ?, 1, ?)").bind(ulid(), docId, mediaId, by),
  ];
}

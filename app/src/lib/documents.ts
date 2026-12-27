import { db, env, setting } from "./db";

/**
 * C10-06..08, A4-12, A2-14, C14-12, C21-03: a client's documents.
 *
 * A stored document is a `documents` row with one or more versions, each a
 * media row of kind 'document' (PDF, image, Word or Excel; images are stored
 * as 'document' too, so they never appear among house or job photos). Job
 * reports are not stored: they are derived from released jobs. A saved
 * resource is a document row pointing at the library item, with no versions
 * of its own (it shows whatever the library item holds now).
 */

export * from "./doc-types";

/** BR-21: the largest single document. */
export async function documentMaxBytes(): Promise<number> {
  const mb = await setting<number>("document_max_mb", 50);
  return Math.max(1, Number(mb) || 50) * 1024 * 1024;
}

export type DocRow = {
  id: string;
  user_id: string;
  property_id: string | null;
  job_id: string | null;
  job_name: string | null;
  type: string;
  title: string;
  caption: string | null;
  client_visible: number;
  important: number;
  resource_id: string | null;
  /** C10-09: a web link instead of a file. */
  url: string | null;
  added_by: string | null;
  added_by_name: string | null;
  added_by_staff: number;
  created_at: number;
  updated_at: number;
  /** The newest version's file (or the library item's file for a saved resource). */
  media_id: string | null;
  mime: string | null;
  bytes: number | null;
  versions: number;
};

/** A derived job report (C14-12), listed beside stored documents. */
export type ReportRow = { job_id: string; job_name: string; title: string; created_at: number };

/**
 * Every document for a client, newest first. `forClient` keeps only those
 * switched to "Visible to client" and drops saved resources Steve has since
 * unpublished. The only reader of the documents table for lists.
 */
export async function listDocuments(userId: string, opts: { forClient: boolean; jobId?: string }): Promise<DocRow[]> {
  const d = await db();
  const { results } = await d
    .prepare(
      `SELECT doc.*, j.name AS job_name, u.name AS added_by_name,
              COALESCE(v.media_id, r.media_id) AS media_id, m.mime, m.bytes,
              (SELECT COUNT(*) FROM document_versions x WHERE x.document_id = doc.id) AS versions
         FROM documents doc
         LEFT JOIN jobs j ON j.id = doc.job_id
         LEFT JOIN users u ON u.id = doc.added_by
         LEFT JOIN document_versions v ON v.document_id = doc.id
              AND v.version = (SELECT MAX(version) FROM document_versions y WHERE y.document_id = doc.id)
         LEFT JOIN resources r ON r.id = doc.resource_id
         LEFT JOIN media m ON m.id = COALESCE(v.media_id, r.media_id)
        WHERE doc.user_id = ?1
          AND (?2 = 0 OR (doc.client_visible = 1 AND (doc.resource_id IS NULL OR r.published = 1)))
          AND (?3 IS NULL OR doc.job_id = ?3)
        ORDER BY doc.important DESC, doc.created_at DESC`,
    )
    .bind(userId, opts.forClient ? 1 : 0, opts.jobId ?? null)
    .all<DocRow>();
  return results ?? [];
}

/** C14-12: one job report per released job. */
export async function listReports(userId: string, jobId?: string): Promise<ReportRow[]> {
  const d = await db();
  const { results } = await d
    .prepare(
      `SELECT id AS job_id, name AS job_name, COALESCE(released_at, updated_at) AS created_at
         FROM jobs WHERE user_id = ?1 AND status IN ('Completed','Paid') AND (?2 IS NULL OR id = ?2)
        ORDER BY created_at DESC`,
    )
    .bind(userId, jobId ?? null)
    .all<{ job_id: string; job_name: string; created_at: number }>();
  return (results ?? []).map((r) => ({ ...r, title: `Job report ${r.job_name}` }));
}

export type VersionRow = { version: number; media_id: string; mime: string; bytes: number | null; created_at: number; added_by_name: string | null };

export async function documentVersions(documentId: string): Promise<VersionRow[]> {
  const d = await db();
  const { results } = await d
    .prepare(
      `SELECT v.version, v.media_id, m.mime, m.bytes, v.created_at, u.name AS added_by_name
         FROM document_versions v JOIN media m ON m.id = v.media_id LEFT JOIN users u ON u.id = v.added_by
        WHERE v.document_id = ? ORDER BY v.version DESC`,
    )
    .bind(documentId)
    .all<VersionRow>();
  return results ?? [];
}

/** Remove media rows and their R2 objects (document versions, replaced library files). */
export async function deleteMedia(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const d = await db();
  const e = await env();
  for (const id of ids) {
    const row = await d.prepare("SELECT r2_key FROM media WHERE id = ?").bind(id).first<{ r2_key: string }>();
    if (!row) continue;
    try {
      await e.MEDIA.delete(row.r2_key);
    } catch {
      // Already gone is fine; the row still goes.
    }
    await d.prepare("DELETE FROM media WHERE id = ?").bind(id).run();
  }
}

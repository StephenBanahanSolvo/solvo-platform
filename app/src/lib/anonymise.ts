/**
 * X-05, BR-52: delete a client's personal data. Shared by the owner's
 * deletion on request (A9-08) and the daily inactive-account sweep in
 * src/worker.ts, so the two cannot drift. Pure D1/R2: no Next imports,
 * because the Worker entry imports it too.
 *
 * The user row survives, renamed, so jobs, bills, charges and the credit
 * ledger keep their financial meaning (kept as the law requires). House and
 * job media, and every document on the client's record with all its
 * versions, are deleted from storage now.
 */
export async function anonymiseClient(
  d: D1Database,
  bucket: R2Bucket,
  u: { id: string; client_code: string | null },
  t: number,
): Promise<{ files: number; statements: D1PreparedStatement[] }> {
  const id = u.id;
  const fileWhere = `(owner_user_id = ?1 AND thread_id IS NULL)
     OR job_id IN (SELECT id FROM jobs WHERE user_id = ?1)
     OR id IN (SELECT v.media_id FROM document_versions v JOIN documents doc ON doc.id = v.document_id WHERE doc.user_id = ?1)`;
  const { results: files } = await d
    .prepare(`SELECT id, r2_key FROM media WHERE ${fileWhere}`)
    .bind(id)
    .all<{ id: string; r2_key: string }>();
  for (const f of files ?? []) {
    try {
      await bucket.delete(f.r2_key);
    } catch {}
  }
  const label = `Deleted client ${u.client_code ?? ""}`.trim();
  const anon = `deleted-${id.toLowerCase()}@deleted.invalid`;
  return {
    files: files?.length ?? 0,
    statements: [
      // Media first: its subquery reads document_versions, which goes with the documents.
      d.prepare(`DELETE FROM media WHERE ${fileWhere}`).bind(id),
      d.prepare("DELETE FROM documents WHERE user_id = ?").bind(id),
      d.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id),
      d.prepare("DELETE FROM todo_items WHERE user_id = ?").bind(id),
      d.prepare("DELETE FROM notifications WHERE user_id = ?").bind(id),
      d.prepare("DELETE FROM sections WHERE property_id IN (SELECT id FROM properties WHERE user_id = ?)").bind(id),
      d
        .prepare(
          `UPDATE properties SET label = 'Deleted', address_text = NULL, postcode = NULL, lat = NULL, lng = NULL, notes = NULL,
                  access_notes = NULL, heating = NULL, water_heater = NULL, updated_at = ? WHERE user_id = ?`,
        )
        .bind(t, id),
      d.prepare("UPDATE jobs SET client_note = NULL, access_override = NULL, updated_at = ? WHERE user_id = ?").bind(t, id),
      // C16-07: task wording is the client's own, like the description.
      d.prepare("UPDATE job_tasks SET description = NULL, name = 'Task' WHERE job_id IN (SELECT id FROM jobs WHERE user_id = ?)").bind(id),
      d.prepare("UPDATE job_messages SET body = '(removed at the client''s request)' WHERE author_id = ?").bind(id),
      d
        .prepare(
          `UPDATE users SET name = ?, email = ?, phone = NULL, password_hash = 'deleted', internal_notes = NULL,
                  is_member = 0, email_notifications = 0, anonymised_at = ?, retention_delete_at = NULL, updated_at = ? WHERE id = ?`,
        )
        .bind(label, anon, t, t, id),
      // The change log names the actor; a deleted person's name must not survive there either.
      d.prepare("UPDATE audit_log SET actor_name = ? WHERE actor_id = ?").bind(label, id),
    ],
  };
}

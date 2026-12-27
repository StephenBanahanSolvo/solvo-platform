import { db } from "./db";

/** C21, A12: Steve's library. A published item is open to every signed-in account. */
export type Resource = {
  id: string;
  title: string;
  description: string | null;
  category: string | null;
  media_id: string | null;
  published: number;
  sort_order: number;
  mime: string | null;
  bytes: number | null;
  updated_at: number;
};

export async function listResources(opts: { publishedOnly: boolean }): Promise<Resource[]> {
  const d = await db();
  const { results } = await d
    .prepare(
      `SELECT r.*, m.mime, m.bytes FROM resources r LEFT JOIN media m ON m.id = r.media_id
        WHERE (? = 0 OR (r.published = 1 AND r.media_id IS NOT NULL))
        ORDER BY COALESCE(r.category, 'zzz'), r.sort_order, r.title`,
    )
    .bind(opts.publishedOnly ? 1 : 0)
    .all<Resource>();
  return results ?? [];
}

/** Which library items this person has saved to their documents (C21-03). */
export async function savedResourceIds(userId: string): Promise<Set<string>> {
  const d = await db();
  const { results } = await d
    .prepare("SELECT resource_id FROM documents WHERE user_id = ? AND resource_id IS NOT NULL")
    .bind(userId)
    .all<{ resource_id: string }>();
  return new Set((results ?? []).map((r) => r.resource_id));
}

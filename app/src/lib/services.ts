import { db } from "./db";

/** C22, A13: the services catalogue. Prices are read here and shown through rates.ts servicePrice (BR-51). */
export type Service = {
  id: string;
  title: string;
  description: string | null;
  included: string | null;
  /** C22-04: optional full write-up (markdown), shown at /services/<id>. */
  details: string | null;
  /** C22-07, A13-03: files asked of the client on a request. */
  upload_prompt: string | null;
  upload_required: number;
  upload_type: string;
  price_eur: number | null;
  price_from: number;
  needs_visit: number;
  sort_order: number;
  active: number;
};

export async function listServices(opts: { activeOnly: boolean }): Promise<Service[]> {
  const d = await db();
  const { results } = await d
    .prepare(`SELECT * FROM services WHERE (? = 0 OR active = 1) ORDER BY sort_order, title`)
    .bind(opts.activeOnly ? 1 : 0)
    .all<Service>();
  return results ?? [];
}

export async function getService(id: string): Promise<Service | null> {
  const d = await db();
  return d.prepare("SELECT * FROM services WHERE id = ?").bind(id).first<Service>();
}

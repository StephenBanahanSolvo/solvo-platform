import { db } from "./db";
import type { JobFull } from "./jobview";
import { lineAmount } from "./rates";

/**
 * A6-08 bill summary, C14-06 report: labour lines at actual hours (or the
 * quoted price), plus materials at cost + margin (A6-07, BR-35), minus credit
 * (BR-17, applied once at release and then kept on the job). A2-29: for a job
 * paid in advance, the amount paid IS the price: the work is still recorded
 * (`work`), but the bill is the amount paid and nothing is due. One function, so
 * the technician, the office and the client see the same arithmetic.
 */

export type Material = {
  id: string;
  description: string;
  quantity: number;
  unit_cost_eur: number;
  margin_pct: number;
  receipt_media_id: string | null;
};

export const r2 = (n: number) => Math.round(n * 100) / 100;
export const materialPrice = (m: Material) => r2(m.quantity * m.unit_cost_eur * (1 + m.margin_pct / 100));

export async function materials(jobId: string): Promise<Material[]> {
  const d = await db();
  const { results } = await d.prepare("SELECT * FROM job_materials WHERE job_id = ? ORDER BY created_at").bind(jobId).all<Material>();
  return results ?? [];
}

export function bill(full: JobFull, mats: Material[]) {
  const labour = r2(full.lines.reduce((s, l) => s + lineAmount(l, true), 0));
  const materialsTotal = r2(mats.reduce((s, m) => s + materialPrice(m), 0));
  const subtotal = r2(labour + materialsTotal);
  const credit = r2(full.job.credit_applied_eur ?? 0);
  if (full.job.prepaid_eur != null) {
    const prepaid = r2(full.job.prepaid_eur);
    return { labour, materials: materialsTotal, work: subtotal, subtotal: prepaid, credit: 0, prepaid, paidInAdvance: true, due: 0 };
  }
  return { labour, materials: materialsTotal, work: subtotal, subtotal, credit, prepaid: 0, paidInAdvance: false, due: r2(Math.max(0, subtotal - credit)) };
}

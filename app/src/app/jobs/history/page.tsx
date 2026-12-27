import Link from "next/link";
import { redirect } from "next/navigation";
import StatusPill from "@/components/StatusPill";
import { currentUser } from "@/lib/auth";
import { formatDay } from "@/lib/availability";
import { db } from "@/lib/db";
import { jobTypes } from "@/lib/jobtypes";
import { eurExact, lineAmount } from "@/lib/rates";

export const dynamic = "force-dynamic";
export const metadata = { title: "Work history" };

/**
 * C9: completed, paid, cancelled — and declined, which C9 does not list but
 * which would otherwise appear nowhere (flagged to Steve). Newest first,
 * filterable by property and job type (C9-04). The phone layout drops the
 * description column (C9-02).
 */
export default async function HistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ property?: string; type?: string }>;
}) {
  const user = await currentUser();
  if (!user) redirect("/login");
  const { property, type } = await searchParams;
  const d = await db();
  const where = ["j.user_id = ?", "j.status IN ('Paid','Cancelled')"];
  const binds: string[] = [user.id];
  if (property) {
    where.push("j.property_id = ?");
    binds.push(property);
  }
  if (type) {
    where.push("EXISTS (SELECT 1 FROM job_types_chosen t WHERE t.job_id = j.id AND t.type_key = ?)");
    binds.push(type);
  }
  const [{ results }, props, types] = await Promise.all([
    d
      .prepare(
        `SELECT j.id, j.name, j.status, j.client_note,
                COALESCE(j.confirmed_start, j.cancelled_at, j.declined_at, j.updated_at) AS at
           FROM jobs j WHERE ${where.join(" AND ")} ORDER BY at DESC LIMIT 200`,
      )
      .bind(...binds)
      .all<{ id: string; name: string; status: string; client_note: string | null; at: number }>(),
    d.prepare("SELECT id, label FROM properties WHERE user_id = ? ORDER BY created_at").bind(user.id).all<{ id: string; label: string }>(),
    jobTypes(),
  ]);
  const ids = (results ?? []).map((r) => r.id);
  const lines = ids.length
    ? (
        await d
          .prepare(`SELECT job_id, mode, hours, actual_hours, rate_eur, quote_eur FROM job_lines WHERE pending = 0 AND job_id IN (${ids.map(() => "?").join(",")})`)
          .bind(...ids)
          .all<{ job_id: string; mode: "hours" | "quote"; hours: number | null; actual_hours: number | null; rate_eur: number | null; quote_eur: number | null }>()
      ).results ?? []
    : [];
  const mats = ids.length
    ? (
        await d
          .prepare(`SELECT job_id, quantity, unit_cost_eur, margin_pct FROM job_materials WHERE job_id IN (${ids.map(() => "?").join(",")})`)
          .bind(...ids)
          .all<{ job_id: string; quantity: number; unit_cost_eur: number; margin_pct: number }>()
      ).results ?? []
    : [];
  // The job's cost: work plus materials (credit is a way of paying it, not a discount).
  const cost = (id: string) =>
    lines.filter((l) => l.job_id === id).reduce((s, l) => s + lineAmount(l, true), 0) +
    mats.filter((m) => m.job_id === id).reduce((s, m) => s + Math.round(m.quantity * m.unit_cost_eur * (1 + m.margin_pct / 100) * 100) / 100, 0);

  return (
    <div className="stack">
      <h1>Work history</h1>
      <p><Link href="/jobs">Upcoming work</Link></p>
      <form method="get" className="inline-fields card">
        {(props.results ?? []).length > 1 && (
          <div className="field">
            <label htmlFor="property">Property</label>
            <select id="property" name="property" defaultValue={property ?? ""}>
              <option value="">All</option>
              {(props.results ?? []).map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </div>
        )}
        <div className="field">
          <label htmlFor="type">Type</label>
          <select id="type" name="type" defaultValue={type ?? ""}>
            <option value="">All</option>
            {types.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
          </select>
        </div>
        <button className="btn btn-secondary" type="submit">Filter</button>
      </form>
      {!results?.length ? (
        <div className="card empty"><p>No finished jobs yet.</p></div>
      ) : (
        <div className="card table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Job</th>
                <th scope="col">Date</th>
                <th scope="col" className="hide-phone">Description</th>
                <th scope="col" className="num">Cost</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {results.map((j) => (
                <tr key={j.id}>
                  <td className="mono"><Link className="row-link" href={`/jobs/${j.id}`}>{j.name}</Link></td>
                  <td>{formatDay(j.at)}</td>
                  <td className="hide-phone">{(j.client_note ?? "").slice(0, 90)}</td>
                  <td className="num">{["Completed", "Paid"].includes(j.status) ? eurExact(cost(j.id)) : "—"}</td>
                  <td><StatusPill status={j.status} client /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

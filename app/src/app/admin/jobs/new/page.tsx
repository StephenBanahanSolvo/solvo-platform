import Link from "next/link";
import { requireOfficePage } from "@/lib/authz";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "Create job" };

/**
 * A2-01 / A4-11: the office creates a job for a client — for example when
 * quoting on site. It starts as a draft owned by the client and goes straight
 * to the job screen, where it is proposed (BR-38) or confirmed as an emergency.
 */
export default async function NewAdminJobPage({
  searchParams,
}: {
  searchParams: Promise<{ client?: string; error?: string }>;
}) {
  await requireOfficePage();
  const { client, error } = await searchParams;
  const d = await db();
  const { results } = await d
    .prepare(
      `SELECT p.id AS property_id, p.label, p.address_text, u.id AS user_id, u.name, u.email, u.client_code
         FROM properties p JOIN users u ON u.id = p.user_id
        WHERE u.role = 'client' ${client ? "AND u.id = ?" : ""}
        ORDER BY u.name, p.created_at`,
    )
    .bind(...(client ? [client] : []))
    .all<{ property_id: string; label: string; address_text: string | null; user_id: string; name: string | null; email: string; client_code: string | null }>();

  return (
    <div className="stack narrow">
      <Link className="backlink" href="/admin/jobs">
        <span aria-hidden="true">&larr;</span> Back to all jobs
      </Link>
      <h1>Create a job</h1>
      {error && <div className="msg msg-error" role="alert">{error}</div>}
      {!results?.length ? (
        <div className="card empty"><p>No client has a property yet. Clients add one when they join.</p></div>
      ) : (
        <form method="post" action="/api/admin/jobs/create" className="card">
          <fieldset>
            <legend>Client and property</legend>
            {results.map((r, i) => (
              <label key={r.property_id} className="checkbox">
                <input type="radio" name="property_id" value={r.property_id} required defaultChecked={i === 0 && !!client} />
                <span>
                  <strong>{r.name ?? r.email}</strong> <span className="mono muted">{r.client_code}</span>
                  <br />
                  {r.label}: {r.address_text ?? "no address"}
                </span>
              </label>
            ))}
          </fieldset>
          <div className="field">
            <label htmlFor="note">What is the job?</label>
            <textarea id="note" name="note" rows={3} />
          </div>
          <button className="btn btn-primary" type="submit">Create and open</button>
        </form>
      )}
    </div>
  );
}

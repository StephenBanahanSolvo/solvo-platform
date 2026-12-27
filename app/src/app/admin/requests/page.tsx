import Link from "next/link";
import StatusPill from "@/components/StatusPill";
import { requireOfficePage } from "@/lib/authz";
import { formatDateLong, formatSlot } from "@/lib/availability";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "Requests" };

type Tab = "requests" | "enquiries" | "review";

/**
 * A3: what is waiting for the office, in tabs with counts. Every list is
 * derived from status — nothing here is a maintained queue. Emergencies sit
 * at the top of every tab (A3-02), then members above free accounts
 * (BR-49, A3-08), oldest first within each group. The out-of-area waiting list (A3-07) is
 * Phase 2, so it has no tab.
 */
export default async function RequestsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await requireOfficePage();
  const { tab: tabQ } = await searchParams;
  const tab: Tab = tabQ === "enquiries" || tabQ === "review" ? tabQ : "requests";
  const d = await db();

  const [reqs, enqs, review] = await Promise.all([
    d
      .prepare(
        `SELECT j.id, j.name, j.status, j.is_emergency, j.requested_start, j.changes_requested_at,
                u.name AS client_name, u.email, u.is_member,
                COALESCE((SELECT MAX(created_at) FROM job_events e WHERE e.job_id = j.id AND e.to_status = 'Requested'), j.created_at) AS received,
                (SELECT group_concat(type_key, ', ') FROM job_types_chosen t WHERE t.job_id = j.id) AS types
           FROM jobs j JOIN users u ON u.id = j.user_id
          WHERE j.status = 'Requested' OR (j.status = 'Proposed' AND j.changes_requested_at IS NOT NULL)
          ORDER BY j.is_emergency DESC, u.is_member DESC, COALESCE(j.changes_requested_at, received)`,
      )
      .all<{ id: string; name: string; status: string; is_emergency: number; requested_start: number | null; changes_requested_at: number | null; client_name: string | null; email: string; is_member: number; received: number | null; types: string | null }>(),
    d
      .prepare(
        `SELECT id, name, email, job_type, urgency, created_at, description FROM enquiries
          WHERE status = 'new' AND spam_reason IS NULL ORDER BY urgency = 'emergency' DESC, created_at`,
      )
      .all<{ id: string; name: string; email: string; job_type: string | null; urgency: string; created_at: number; description: string | null }>(),
    d
      .prepare(
        `SELECT j.id, j.name, j.is_emergency, j.finished_at, u.name AS client_name, u.email, u.is_member
           FROM jobs j JOIN users u ON u.id = j.user_id
          WHERE j.status = 'Under review' ORDER BY j.is_emergency DESC, u.is_member DESC, j.finished_at`,
      )
      .all<{ id: string; name: string; is_emergency: number; finished_at: number | null; client_name: string | null; email: string; is_member: number }>(),
  ]);
  const r = reqs.results ?? [];
  const e = enqs.results ?? [];
  const v = review.results ?? [];

  const tabs: { key: Tab; label: string; n: number }[] = [
    { key: "requests", label: "Client requests", n: r.length },
    { key: "enquiries", label: "Enquiries", n: e.length },
    { key: "review", label: "Completed jobs to review", n: v.length },
  ];

  const Emergency = <span className="pill pill-cancelled"><span aria-hidden="true">▲</span>Emergency</span>;
  // BR-49, A3-08: members are marked and listed first.
  const Member = <span className="pill pill-confirmed"><span aria-hidden="true">✓</span>Member</span>;

  return (
    <div className="stack">
      <h1>Requests and enquiries</h1>
      <nav className="btn-row" aria-label="Tabs">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={`/admin/requests?tab=${t.key}`}
            className={`btn ${t.key === tab ? "btn-primary" : "btn-secondary"}`}
            aria-current={t.key === tab ? "page" : undefined}
          >
            {t.label} ({t.n})
          </Link>
        ))}
      </nav>

      {tab === "requests" &&
        (!r.length ? (
          <div className="card empty"><p>No requests waiting. New ones appear here as soon as a client submits.</p></div>
        ) : (
          <div className="card table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Job</th>
                  <th scope="col">Client</th>
                  <th scope="col">Preferred</th>
                  <th scope="col">Received</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {r.map((j) => (
                  <tr key={j.id}>
                    <td>
                      <Link className="row-link mono" href={`/admin/jobs/${j.id}`}>{j.name}</Link> {j.is_emergency ? Emergency : null}
                      {j.types && <div className="muted">{j.types}</div>}
                    </td>
                    <td>{j.client_name ?? j.email} {j.is_member ? Member : null}</td>
                    <td>{j.requested_start ? formatSlot(j.requested_start) : "—"}</td>
                    <td>{j.received ? formatSlot(j.received) : "—"}</td>
                    <td>
                      <StatusPill status={j.status} />
                      {j.changes_requested_at ? <div className="muted">Client asked for changes</div> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {tab === "enquiries" &&
        (!e.length ? (
          <div className="card empty"><p>No new enquiries.</p></div>
        ) : (
          <div className="card table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">From</th>
                  <th scope="col">Type</th>
                  <th scope="col">Received</th>
                  <th scope="col">What</th>
                </tr>
              </thead>
              <tbody>
                {e.map((q) => (
                  <tr key={q.id}>
                    <td>
                      <Link className="row-link" href={`/admin/enquiries/${q.id}`}>{q.name}</Link>{" "}
                      {q.urgency === "emergency" ? Emergency : null}
                      <div className="muted">{q.email}</div>
                    </td>
                    <td>{q.job_type ?? "—"}</td>
                    <td>{formatDateLong(q.created_at)}</td>
                    <td style={{ maxWidth: "24rem" }}>{(q.description ?? "").slice(0, 140)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {tab === "review" &&
        (!v.length ? (
          <div className="card empty"><p>Nothing to review. Jobs appear here when a technician marks them complete, before the client sees the report and bill.</p></div>
        ) : (
          <div className="card table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Job</th>
                  <th scope="col">Client</th>
                  <th scope="col">Finished</th>
                </tr>
              </thead>
              <tbody>
                {v.map((j) => (
                  <tr key={j.id}>
                    <td><Link className="row-link mono" href={`/admin/jobs/${j.id}`}>{j.name}</Link> {j.is_emergency ? Emergency : null}</td>
                    <td>{j.client_name ?? j.email} {j.is_member ? Member : null}</td>
                    <td>{j.finished_at ? formatDateLong(j.finished_at) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
    </div>
  );
}

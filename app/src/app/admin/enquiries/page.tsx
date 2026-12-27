import Link from "next/link";
import { isOffice } from "@/lib/authz";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDay } from "@/lib/availability";
import EnquiryPill from "@/components/EnquiryPill";

export const dynamic = "force-dynamic";
export const metadata = { title: "Enquiries" };

const FILTERS = [
  { key: "new", label: "New" },
  { key: "handled", label: "Handled" },
  { key: "all", label: "All" },
  { key: "spam", label: "Spam" },
] as const;

/**
 * The browsable enquiry list. Every row leads to the full enquiry.
 *
 * The filter is DERIVED from the status column, not a maintained list: an
 * enquiry leaves "New" exactly when its status changes, with nothing to
 * reconcile (house rule 8).
 */
export default async function AdminEnquiriesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; ok?: string; error?: string }>;
}) {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (!isOffice(user)) redirect("/dashboard?denied=1");

  const { status, ok, error } = await searchParams;
  const filter = FILTERS.some((f) => f.key === status) ? status! : "new";

  const d = await db();
  const base = `SELECT id, name, email, phone, job_type, urgency, status,
                       description, address_text, created_at, spam_reason
                  FROM enquiries`;
  // A3-10: spam sits under its own filter and nowhere else.
  const { results } =
    filter === "spam"
      ? await d.prepare(`${base} WHERE spam_reason IS NOT NULL ORDER BY created_at DESC`).all<Row>()
      : filter === "all"
        ? await d.prepare(`${base} WHERE spam_reason IS NULL ORDER BY created_at DESC`).all<Row>()
        : await d
            .prepare(`${base} WHERE status = ? AND spam_reason IS NULL ORDER BY created_at DESC`)
            .bind(filter)
            .all<Row>();
  const spamN = (await d.prepare("SELECT COUNT(*) AS n FROM enquiries WHERE spam_reason IS NOT NULL").first<{ n: number }>())?.n ?? 0;

  const rows = results ?? [];

  return (
    <div className="stack">
      <Link className="backlink" href="/admin">
        <span aria-hidden="true">&larr;</span> Back to admin
      </Link>

      <div>
        <h1>Enquiries</h1>
        <p className="muted">
          Sent through the enquiry form. Anyone can send one — they do not need
          an account.
        </p>
      </div>

      {ok && (
        <div className="msg msg-ok" role="status">
          {ok}
        </div>
      )}
      {error && (
        <div className="msg msg-error" role="alert">
          {error}
        </div>
      )}

      <nav className="filter-bar" aria-label="Filter enquiries">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            className={`btn ${filter === f.key ? "btn-primary" : "btn-secondary"}`}
            href={`/admin/enquiries?status=${f.key}`}
            aria-current={filter === f.key ? "page" : undefined}
          >
            {f.label}
            {f.key === "spam" && spamN > 0 ? ` (${spamN})` : ""}
          </Link>
        ))}
      </nav>

      {filter === "spam" && (
        <div className="card">
          <p className="muted">
            Caught by the enquiry form&apos;s spam check. These sent no emails and raised no notification. Open one to see
            why it was caught, or move it back with Not spam.
          </p>
          {rows.length > 0 && (
            <details>
              <summary className="btn btn-secondary">Delete all spam…</summary>
              <form method="post" action="/api/admin/enquiries/delete" style={{ marginTop: "0.75rem" }}>
                <input type="hidden" name="all_spam" value="1" />
                <input type="hidden" name="from" value="spam" />
                <p>Delete all {rows.length} for good, with any files? This cannot be undone.</p>
                <button className="btn btn-danger" type="submit">Yes, delete all spam</button>
              </form>
            </details>
          )}
        </div>
      )}

      {rows.length === 0 ? (
        <div className="card empty">
          <p>
            {filter === "new"
              ? "No new enquiries."
              : filter === "handled"
                ? "Nothing marked handled yet."
                : filter === "spam"
                  ? "No spam caught."
                : "No enquiries yet."}
          </p>
        </div>
      ) : (
        <div className="card table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">From</th>
                <th scope="col">About</th>
                <th scope="col">Sent</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id}>
                  <td>
                    <Link className="row-link" href={`/admin/enquiries/${e.id}`}>
                      {e.name}
                    </Link>
                    <div className="muted">{e.email}</div>
                  </td>
                  <td>
                    {e.job_type ?? "Not said"}
                    {e.urgency === "emergency" && (
                      <div>
                        <span className="pill pill-cancelled">
                          <span aria-hidden="true">▲</span>Emergency
                        </span>
                      </div>
                    )}
                  </td>
                  <td>{formatDay(e.created_at)}</td>
                  <td>
                    {e.spam_reason ? (
                      <>
                        <span className="pill pill-cancelled"><span aria-hidden="true">✕</span>Spam</span>
                        <div className="muted">{e.spam_reason}</div>
                      </>
                    ) : (
                      <EnquiryPill status={e.status} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

type Row = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  job_type: string | null;
  urgency: string;
  status: string;
  description: string | null;
  address_text: string | null;
  created_at: number;
  spam_reason: string | null;
};

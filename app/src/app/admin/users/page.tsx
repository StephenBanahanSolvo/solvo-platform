import Link from "next/link";
import { isOffice } from "@/lib/authz";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDay } from "@/lib/availability";
import MemberPill from "@/components/MemberPill";
import RolePill from "@/components/RolePill";
import { shownEmail } from "@/lib/officerun";

export const dynamic = "force-dynamic";
export const metadata = { title: "People" };

const FILTERS = [
  { key: "all", label: "Everyone", where: "" },
  { key: "clients", label: "Clients", where: "AND u.role = 'client'" },
  { key: "staff", label: "Staff", where: "AND u.role = 'admin'" },
] as const;

/**
 * Everyone with an account, browsable — not just clients.
 *
 * It listed `role = 'client'` only, which meant a staff account's own house
 * profile was reachable from nowhere: Sam's has eight rooms in it and could
 * not be opened from admin at all. Anyone who can own a property can be
 * opened here.
 *
 * Search is a plain GET form, so a filtered list is a URL you can keep.
 */
export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; role?: string; ok?: string; error?: string }>;
}) {
  const me = await currentUser();
  if (!me) redirect("/login");
  if (!isOffice(me)) redirect("/dashboard?denied=1");

  const { q, role, ok, error } = await searchParams;
  const term = (q ?? "").trim();
  const filter = FILTERS.find((f) => f.key === role) ?? FILTERS[0];

  const d = await db();
  const sql = `SELECT u.id, u.name, u.email, u.phone, u.role, u.staff_role, u.client_code, u.office_run, u.is_company, u.contact_name,
                      u.is_member, u.membership_requested_at, u.created_at, u.email_verified_at,
                      (SELECT COUNT(*) FROM jobs j WHERE j.user_id = u.id) AS jobs,
                      (SELECT COUNT(*) FROM properties p WHERE p.user_id = u.id) AS properties
                 FROM users u
                WHERE 1 = 1 ${filter.where}`;
  const { results } = term
    ? await d
        .prepare(
          `${sql} AND (u.name LIKE ?1 OR u.email LIKE ?1 OR u.client_code LIKE ?1
                       OR u.phone LIKE ?1 OR u.contact_name LIKE ?1)
             ORDER BY u.role, u.created_at DESC`,
        )
        .bind(`%${term}%`)
        .all<Row>()
    : await d.prepare(`${sql} ORDER BY u.role, u.created_at DESC`).all<Row>();

  const rows = results ?? [];
  const qs = (over: Record<string, string>) => {
    const p = new URLSearchParams();
    if (term) p.set("q", term);
    if (filter.key !== "all") p.set("role", filter.key);
    for (const [k, v] of Object.entries(over)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    const s = p.toString();
    return s ? `/admin/users?${s}` : "/admin/users";
  };

  return (
    <div className="stack">
      <Link className="backlink" href="/admin">
        <span aria-hidden="true">&larr;</span> Back to admin
      </Link>

      <div className="btn-row" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
        <div>
          <h1>People</h1>
          <p className="muted" style={{ marginBottom: 0 }}>
            Everyone with an account — clients and staff. Open anyone to see
            their house profile.
          </p>
        </div>
        {/* A4-17: a client the office adds and runs until handover. */}
        <Link className="btn btn-primary" href="/admin/users/new">Add a client</Link>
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

      <nav className="filter-bar" aria-label="Filter people">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            className={`btn ${filter.key === f.key ? "btn-primary" : "btn-secondary"}`}
            href={qs({ role: f.key === "all" ? "" : f.key })}
            aria-current={filter.key === f.key ? "page" : undefined}
          >
            {f.label}
          </Link>
        ))}
      </nav>

      <form method="get" action="/admin/users" className="card filter-bar">
        {filter.key !== "all" && (
          <input type="hidden" name="role" value={filter.key} />
        )}
        <div className="field" style={{ marginBottom: 0, flex: "1 1 14rem" }}>
          <label htmlFor="q">Search by name, email, phone or code</label>
          <input id="q" name="q" type="search" defaultValue={term} />
        </div>
        <button className="btn btn-primary" type="submit">
          Search
        </button>
        {term && (
          <Link className="btn btn-secondary" href={qs({ q: "" })}>
            Clear
          </Link>
        )}
      </form>

      <p className="muted">
        {term
          ? `${rows.length} matching “${term}”.`
          : `${rows.length} ${rows.length === 1 ? "person" : "people"}.`}
      </p>

      {rows.length === 0 ? (
        <div className="card empty">
          <p>{term ? "Nobody matches that." : "Nobody here yet."}</p>
        </div>
      ) : (
        <div className="card table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Contact</th>
                <th scope="col">Role</th>
                <th scope="col">Member</th>
                <th scope="col">House</th>
                <th scope="col" className="num">
                  Visits
                </th>
                <th scope="col">Joined</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id}>
                  <td>
                    <Link className="row-link" href={`/admin/users/${u.id}`}>
                      {u.name ?? u.email}
                    </Link>
                    {u.client_code && (
                      <div className="muted mono">{u.client_code}</div>
                    )}
                    {u.is_company && u.contact_name ? <div className="muted">Contact: {u.contact_name}</div> : null}
                    {u.office_run ? <div><span className="pill pill-requested">Office-run</span></div> : null}
                  </td>
                  <td>
                    {shownEmail(u.email) || <span className="muted">No email yet</span>}
                    <div className="muted">{u.phone || "No phone"}</div>
                  </td>
                  <td>
                    <RolePill role={u.role} staffRole={u.staff_role} />
                  </td>
                  <td>
                    {u.role === "client" ? (
                      <MemberPill isMember={u.is_member} requested={u.membership_requested_at} />
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td>
                    {u.properties ? (
                      <Link href={`/admin/users/${u.id}/house`}>View</Link>
                    ) : (
                      <span className="muted">None yet</span>
                    )}
                  </td>
                  <td className="num">{u.jobs}</td>
                  <td>{formatDay(u.created_at)}</td>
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
  office_run: number;
  is_company: number;
  contact_name: string | null;
  name: string | null;
  email: string;
  phone: string | null;
  role: string;
  staff_role: string | null;
  client_code: string | null;
  is_member: number;
  membership_requested_at: number | null;
  created_at: number;
  email_verified_at: number | null;
  jobs: number;
  properties: number;
};

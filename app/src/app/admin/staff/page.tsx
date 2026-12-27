import { requireOwnerPage } from "@/lib/authz";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "Staff and roles" };

const ROLE_WORDS: Record<string, string> = {
  owner: "Owner — everything",
  office: "Office — requests, proposals, calendar, clients",
  technician: "Technician — only their assigned jobs",
};

export default async function StaffPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const me = await requireOwnerPage();
  const { ok, error } = await searchParams;
  const d = await db();
  const { results: staff } = await d
    .prepare(
      `SELECT id, name, email, phone, COALESCE(staff_role,'owner') AS staff_role, finance_access
         FROM users WHERE role = 'admin' ORDER BY staff_role, name`,
    )
    .all<{ id: string; name: string | null; email: string; phone: string | null; staff_role: string; finance_access: number }>();

  return (
    <div className="stack">
      <div>
        <h1>Staff and roles</h1>
        <p className="muted">
          Who can do what. Owners see and change everything. Office
          staff run requests, proposals, the calendar and clients, and see
          money only if you allow it. Technicians see only the jobs assigned to
          them. Changes take effect on their next page load.
        </p>
      </div>
      {ok && <div className="msg msg-ok" role="status">{ok}</div>}
      {error && <div className="msg msg-error" role="alert">{error}</div>}

      <div className="card table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Person</th>
              <th scope="col">Role</th>
              <th scope="col">Can see money</th>
              <th scope="col">Save</th>
            </tr>
          </thead>
          <tbody>
            {(staff ?? []).map((s) => {
              const self = s.id === me.id;
              return (
                <tr key={s.id}>
                  <td>
                    {s.name ?? s.email}
                    <div className="muted">{s.email}</div>
                  </td>
                  <td colSpan={3}>
                    {self ? (
                      <span className="muted">{ROLE_WORDS[s.staff_role]} (you — another owner must change this)</span>
                    ) : (
                      <form method="post" action="/api/admin/staff" className="inline-fields">
                        <input type="hidden" name="user_id" value={s.id} />
                        <div className="field">
                          <label className="sr-only" htmlFor={`role-${s.id}`}>Role for {s.name ?? s.email}</label>
                          <select id={`role-${s.id}`} name="staff_role" defaultValue={s.staff_role}>
                            <option value="owner">{ROLE_WORDS.owner}</option>
                            <option value="office">{ROLE_WORDS.office}</option>
                            <option value="technician">{ROLE_WORDS.technician}</option>
                            <option value="client">Not staff any more (becomes a client account)</option>
                          </select>
                        </div>
                        <label className="checkbox" style={{ marginBottom: 0 }}>
                          <input type="checkbox" name="finance_access" value="1" defaultChecked={!!s.finance_access} />
                          <span>Office can see money</span>
                        </label>
                        <button className="btn btn-secondary" type="submit">Save</button>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <form method="post" action="/api/admin/staff" className="card">
        <h2>Add someone to staff</h2>
        <p className="muted">
          They need an account first: ask them to join at /signup with their
          own email, then add that email here.
        </p>
        <div className="inline-fields">
          <div className="field" style={{ flex: "1 1 16rem" }}>
            <label htmlFor="email">Their email</label>
            <input id="email" name="email" type="email" required />
          </div>
          <div className="field">
            <label htmlFor="new-role">Role</label>
            <select id="new-role" name="staff_role" defaultValue="technician">
              <option value="technician">{ROLE_WORDS.technician}</option>
              <option value="office">{ROLE_WORDS.office}</option>
              <option value="owner">{ROLE_WORDS.owner}</option>
            </select>
          </div>
          <button className="btn btn-primary" type="submit">Add to staff</button>
        </div>
      </form>
    </div>
  );
}

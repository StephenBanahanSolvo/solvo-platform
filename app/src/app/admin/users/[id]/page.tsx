import Link from "next/link";
import { canSeeFinances, isOffice, isOwner } from "@/lib/authz";
import ClientExtras from "@/components/ClientExtras";
import ClientMoney from "@/components/ClientMoney";
import Fold from "@/components/Fold";
import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDateLong, formatDay } from "@/lib/availability";
import StatusPill from "@/components/StatusPill";
import MemberPill from "@/components/MemberPill";
import RolePill from "@/components/RolePill";
import EnquiryPill from "@/components/EnquiryPill";
import { mediaSummary } from "@/lib/format";
import DocumentList from "@/components/DocumentList";
import DocumentUploader from "@/components/DocumentUploader";
import DocumentLinkForm from "@/components/DocumentLinkForm";
import { shownEmail } from "@/lib/officerun";
import { documentMaxBytes, listDocuments, listReports } from "@/lib/documents";

export const dynamic = "force-dynamic";
export const metadata = { title: "Person" };

/**
 * One person's record: who they are, their visits, their enquiries, and the
 * way in to their house profile.
 *
 * Staff accounts appear here too, because a staff account can own a house
 * profile — Sam's does — and a list of clients alone left it unreachable.
 * Membership is a client-only idea, so that control is only offered for one.
 *
 * Enquiries are matched on email, because an enquiry is written by somebody
 * who may not have had an account at the time — `converted_user_id` is only
 * set when the link was made explicitly, so it is used first and the email is
 * the fallback.
 */
export default async function AdminPersonPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string; open?: string }>;
}) {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (!isOffice(user)) redirect("/dashboard?denied=1");

  const { id } = await params;
  const { ok, error, open } = await searchParams;

  const d = await db();
  const c = await d
    .prepare(
      `SELECT id, name, email, phone, nif, role, staff_role, client_code, is_member, membership_requested_at, member_since,
              email_verified_at, created_at, anonymised_at, deletion_requested_at, last_active_at, retention_delete_at,
              membership_source, stripe_sub_status, membership_ends_at, stripe_subscription_id,
              office_run, is_company, contact_name, handed_over_at, password_hash = 'unclaimed' AS unclaimed
         FROM users WHERE id = ?`,
    )
    .bind(id)
    .first<{
      id: string;
      name: string | null;
      email: string;
      phone: string | null;
      nif: string | null;
      role: string;
      staff_role: string | null;
      client_code: string | null;
      is_member: number;
  membership_requested_at: number | null;
      membership_source: string | null;
      stripe_sub_status: string | null;
      membership_ends_at: number | null;
      stripe_subscription_id: string | null;
      member_since: number | null;
      email_verified_at: number | null;
      created_at: number;
      anonymised_at: number | null;
      deletion_requested_at: number | null;
      last_active_at: number | null;
      retention_delete_at: number | null;
      office_run: number;
      is_company: number;
      contact_name: string | null;
      handed_over_at: number | null;
      unclaimed: number;
    }>();
  if (!c) notFound();
  const deleted = !!c.anonymised_at;

  const [{ results: jobs }, { results: enquiries }, property, counts] =
    await Promise.all([
      d
        .prepare(
          `SELECT id, name, status, requested_start, confirmed_start, duration_min,
                  client_note
             FROM jobs WHERE user_id = ?
            ORDER BY COALESCE(confirmed_start, requested_start) DESC`,
        )
        .bind(c.id)
        .all<{
          id: string;
          name: string;
          status: string;
          requested_start: number | null;
          confirmed_start: number | null;
          duration_min: number | null;
          client_note: string | null;
        }>(),
      d
        .prepare(
          `SELECT id, job_type, urgency, status, description, created_at
             FROM enquiries
            WHERE (converted_user_id = ?1 OR LOWER(email) = LOWER(?2)) AND spam_reason IS NULL
            ORDER BY created_at DESC`,
        )
        .bind(c.id, c.email)
        .all<{
          id: string;
          job_type: string | null;
          urgency: string;
          status: string;
          description: string | null;
          created_at: number;
        }>(),
      d
        .prepare(
          "SELECT id, address_text FROM properties WHERE user_id = ? ORDER BY created_at LIMIT 1",
        )
        .bind(c.id)
        .first<{ id: string; address_text: string | null }>(),
      d
        .prepare(
          `SELECT
             SUM(CASE WHEN kind = 'photo' THEN 1 ELSE 0 END) AS photos,
             SUM(CASE WHEN kind = 'video' THEN 1 ELSE 0 END) AS videos,
             COUNT(*) AS total
           FROM media
          WHERE owner_user_id = ? AND upload_state = 'complete'
            AND property_id IS NOT NULL AND job_id IS NULL`,
        )
        .bind(c.id)
        .first<{ photos: number | null; videos: number | null; total: number }>(),
    ]);

  const jobList = jobs ?? [];
  const enquiryList = enquiries ?? [];
  const here = `/admin/users/${c.id}`;

  return (
    <div className="stack">
      <Link className="backlink" href="/admin/users">
        <span aria-hidden="true">&larr;</span> Back to people
      </Link>

      <div>
        <h1>{c.name ?? c.email}</h1>
        {c.is_company && c.contact_name ? <p style={{ marginBottom: 0 }}>Contact: {c.contact_name}</p> : null}
        <p className="muted">
          {c.client_code ? <span className="mono">{c.client_code}</span> : null}
          {c.client_code ? " · " : ""}
          Joined {formatDay(c.created_at)}
        </p>
        <div className="btn-row">
          <RolePill role={c.role} staffRole={c.staff_role} />
          {c.is_company ? <span className="pill pill-free">Company</span> : null}
          {c.office_run ? <span className="pill pill-requested">Office-run</span> : null}
          {/* A4-15: their dashboard exactly as they see it, read-only. */}
          {c.role === "client" && !deleted && (
            <Link className="btn btn-secondary" href={`/dashboard?as=${c.id}`}>See as client</Link>
          )}
        </div>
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

      <div className="card stack">
        <h2>Contact</h2>
        <dl className="readout readout-grid">
          <div>
            <dt>Email</dt>
            <dd>
              {shownEmail(c.email) ? <a href={`mailto:${c.email}`}>{c.email}</a> : <span className="muted">Not given yet</span>}
              {shownEmail(c.email) && !c.email_verified_at && !c.office_run && (
                <div className="muted">Not verified yet</div>
              )}
            </dd>
          </div>
          <div>
            <dt>Phone</dt>
            <dd>
              {c.phone ? (
                <a href={`tel:${c.phone.replace(/\s+/g, "")}`}>{c.phone}</a>
              ) : (
                <span className="muted">Not given</span>
              )}
            </dd>
          </div>
          <div>
            <dt>NIF</dt>
            <dd>{c.nif ? <span className="mono">{c.nif}</span> : <span className="muted">Not given</span>}</dd>
          </div>
          <div>
            <dt>Plan</dt>
            <dd>
              {c.role === "client" ? (
                <>
                  <MemberPill isMember={c.is_member} requested={c.membership_requested_at} />
                  {c.member_since ? (
                    <div className="muted">Since {formatDay(c.member_since)}</div>
                  ) : null}
                  {c.is_member ? (
                    <div className="muted">
                      {c.membership_source === "stripe"
                        ? c.membership_ends_at
                          ? `Paid through Stripe; cancelled, ends ${formatDay(c.membership_ends_at)}`
                          : c.stripe_sub_status === "past_due"
                            ? "Paid through Stripe; payment failing, Stripe is retrying"
                            : "Paid through Stripe, active"
                        : "Paid by hand (outside Stripe)"}
                    </div>
                  ) : null}
                </>
              ) : (
                <span className="muted">Staff — no plan</span>
              )}
            </dd>
          </div>
        </dl>

        {c.deletion_requested_at && !deleted && (
          <div className="msg msg-info" role="status">
            They asked for their personal data to be deleted on {formatDay(c.deletion_requested_at)}. The owner carries this
            out at the foot of this page.
          </div>
        )}
        {c.role === "client" && !deleted && c.last_active_at ? (
          <p className="muted">
            Last active {formatDay(c.last_active_at)}.
            {!c.is_member && !c.retention_delete_at ? " Solvo Free accounts are deleted after 2 years without use, with warnings first (BR-52)." : ""}
          </p>
        ) : null}
        {c.retention_delete_at && !deleted && (
          <div className="msg msg-error" role="status">
            Unused for nearly 2 years: this account is due for deletion on {formatDay(c.retention_delete_at)}. The client has
            been emailed; signing in keeps it (BR-52).
          </div>
        )}
        {/* A4-18, A4-19, BR-59: an account the office runs until it is handed over. */}
        {c.office_run && !deleted ? (
          <div className="msg msg-info stack" role="status">
            <p style={{ margin: 0 }}>
              <strong>You run this account.</strong> The app sends them no emails or notifications, and nobody can sign in
              to it, until you hand it over. Tell them about their work yourself; on a proposal you can mark the estimate as
              agreed with them.
            </p>
            {shownEmail(c.email) ? (
              <form method="post" action="/api/admin/clients/office-run">
                <input type="hidden" name="user_id" value={c.id} />
                <input type="hidden" name="action" value="handover" />
                <button className="btn btn-primary" type="submit">Hand over to {c.is_company ? c.name : "them"}</button>
                <p className="hint" style={{ marginBottom: 0 }}>
                  Sends the account set-up link to {c.email}. From then on it is an ordinary Solvo Free account with all its
                  history, and the app emails them like any client.
                </p>
              </form>
            ) : (
              <p style={{ margin: 0 }}>To hand it over, add their email address under Change details.</p>
            )}
          </div>
        ) : null}
        {!c.office_run && c.handed_over_at && c.unclaimed && !deleted ? (
          <form method="post" action="/api/admin/clients/office-run" className="msg msg-info" role="status">
            <input type="hidden" name="user_id" value={c.id} />
            <input type="hidden" name="action" value="resend" />
            <p style={{ marginTop: 0 }}>Handed over on {formatDay(c.handed_over_at)}; they have not set a password yet. The link lasts 14 days.</p>
            <button className="btn btn-secondary" type="submit">Send the set-up link again</button>
          </form>
        ) : null}
        {c.office_run && !deleted ? (
          <>
            <Fold title="Change details">
              <form method="post" action="/api/admin/clients/office-run">
                <input type="hidden" name="user_id" value={c.id} />
                <input type="hidden" name="action" value="details" />
                {c.is_company ? (
                  <div className="field">
                    <label htmlFor="company_name">Company name</label>
                    <input id="company_name" name="company_name" required defaultValue={c.name ?? ""} maxLength={120} />
                  </div>
                ) : null}
                <div className="field">
                  <label htmlFor="cd_name">{c.is_company ? "Contact person" : "Name"}</label>
                  <input id="cd_name" name="name" required defaultValue={(c.is_company ? c.contact_name : c.name) ?? ""} maxLength={120} />
                </div>
                <div className="field">
                  <label htmlFor="cd_phone">Phone</label>
                  <input id="cd_phone" name="phone" type="tel" defaultValue={c.phone ?? ""} maxLength={40} />
                </div>
                <div className="field">
                  <label htmlFor="cd_email">Email</label>
                  <input id="cd_email" name="email" type="email" defaultValue={shownEmail(c.email)} maxLength={200} />
                  <p className="hint">Nothing is sent to it until you hand the account over.</p>
                </div>
                <div className="field">
                  <label htmlFor="cd_nif">NIF</label>
                  <input id="cd_nif" name="nif" inputMode="numeric" defaultValue={c.nif ?? ""} maxLength={20} />
                </div>
                <button className="btn btn-primary" type="submit">Save details</button>
              </form>
            </Fold>
            <Fold title="Add a property">
              <form method="post" action="/api/admin/clients/office-run">
                <input type="hidden" name="user_id" value={c.id} />
                <input type="hidden" name="action" value="property" />
                <div className="field">
                  <label htmlFor="ap_label">Name for the property</label>
                  <input id="ap_label" name="label" required maxLength={60} placeholder="For example Office, or the street name" />
                </div>
                <div className="field">
                  <label htmlFor="ap_address">Address</label>
                  <textarea id="ap_address" name="address" rows={2} required maxLength={500} />
                </div>
                <div className="field">
                  <label htmlFor="ap_access">Access notes</label>
                  <textarea id="ap_access" name="access" rows={2} maxLength={1000} />
                </div>
                <button className="btn btn-primary" type="submit">Add the property</button>
              </form>
            </Fold>
          </>
        ) : null}
        {deleted && <div className="msg msg-info" role="status">This client&apos;s personal data was deleted on {formatDay(c.anonymised_at!)}. Their financial records remain.</div>}
        {c.role === "client" && !deleted && (
          <form method="post" action="/api/admin/clients/membership">
            <input type="hidden" name="user_id" value={c.id} />
            <input type="hidden" name="is_member" value={c.is_member ? "0" : "1"} />
            <input type="hidden" name="return_to" value={here} />
            <button className="btn btn-secondary" type="submit">
              {c.is_member
                ? c.membership_source === "stripe"
                  ? "End Solvo Plus now and stop Stripe payments"
                  : "Deactivate Solvo Plus"
                : "Activate Solvo Plus (paid outside Stripe)"}
            </button>
          </form>
        )}
      </div>

      <Fold title="Enquiries" count={enquiryList.length} open={enquiryList.some((e) => e.status === "new")}>
        {!enquiryList.length ? (
          <p className="muted">Nothing sent through the enquiry form.</p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Sent</th>
                  <th scope="col">About</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {enquiryList.map((e) => (
                  <tr key={e.id}>
                    <td>
                      <Link className="row-link" href={`/admin/enquiries/${e.id}`}>
                        {formatDay(e.created_at)}
                      </Link>
                    </td>
                    <td>
                      {e.job_type ?? "Not said"}
                      {e.urgency === "emergency" ? (
                        <div className="muted">Emergency</div>
                      ) : null}
                    </td>
                    <td>
                      <EnquiryPill status={e.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Fold>
      <Fold title="Jobs" count={jobList.length} open>
        <div>
          <Link className="btn btn-secondary" href={`/admin/jobs/new?client=${c.id}`}>+ Job for this client</Link>
        </div>
        {!jobList.length ? (
          <p className="muted">No jobs yet.</p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Reference</th>
                  <th scope="col">When</th>
                  <th scope="col" className="num">
                    Mins
                  </th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {jobList.map((j) => {
                  const when = j.confirmed_start ?? j.requested_start;
                  return (
                    <tr key={j.id}>
                      <td className="mono">
                        <Link className="row-link" href={`/admin/jobs/${j.id}`}>{j.name}</Link>
                      </td>
                      <td>
                        {when ? formatDateLong(when) : "—"}

                      </td>
                      <td className="num">{j.duration_min ?? "—"}</td>
                      <td>
                        <StatusPill status={j.status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Fold>

      <div className="card stack">
        <h2>Their house</h2>
        {property ? (
          <>
            {property.address_text ? (
              <p className="prose-value">{property.address_text}</p>
            ) : (
              <p className="muted">No address filled in yet.</p>
            )}
            <p className="muted">
              {mediaSummary(counts?.photos ?? 0, counts?.videos ?? 0)}.
            </p>
            <div>
              <Link className="btn btn-primary" href={`${here}/house`}>
                View house profile
              </Link>
            </div>
          </>
        ) : (
          <p className="muted">No house profile yet.</p>
        )}
      </div>

      {c.role === "client" && !deleted && (
        <Fold title="Documents" id="documents" open={open === "documents"}>
          {/* A4-12: every document for this client, including internal ones. */}
          <div className="stack">
            <DocumentList
              docs={await listDocuments(c.id, { forClient: false })}
              reports={canSeeFinances(user) ? await listReports(c.id) : []}
              viewerId={user.id}
              mode="office"
              back={here}
              jobs={jobList.map((j) => ({ id: j.id, name: j.name }))}
              maxMb={Math.round((await documentMaxBytes()) / 1024 / 1024)}
              canUnflag
            />
            <h3>Add a document</h3>
            <p className="muted">Visible to the client unless you untick it. Documents you add never count towards their storage.</p>
            <DocumentUploader forUser={c.id} hiddenOption maxMb={Math.round((await documentMaxBytes()) / 1024 / 1024)} />
            <DocumentLinkForm forUser={c.id} back={`/admin/users/${c.id}`} />
          </div>
        </Fold>
      )}

      {c.role === "client" && !deleted && canSeeFinances(user) && <ClientMoney userId={c.id} here={here} open={open} />}

      {c.role === "client" && <ClientExtras userId={c.id} owner={isOwner(user)} here={here} />}

    </div>
  );
}

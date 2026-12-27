import Link from "next/link";
import { isOffice } from "@/lib/authz";
import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDateLong } from "@/lib/availability";
import JobMediaGrid from "@/components/JobMediaGrid";
import type { JobMedia } from "@/lib/jobview";
import EnquiryPill from "@/components/EnquiryPill";

export const dynamic = "force-dynamic";
export const metadata = { title: "Enquiry" };

/**
 * One enquiry in full, with the way to mark it handled — or to put it back if
 * it was marked by mistake.
 *
 * An enquirer need not have an account, so the matching client (if any) is
 * found by `converted_user_id` first and email second, and the link is only
 * offered when a client actually exists.
 */
export default async function AdminEnquiryPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (!isOffice(user)) redirect("/dashboard?denied=1");

  const { id } = await params;
  const { ok, error } = await searchParams;

  const d = await db();
  const e = await d
    .prepare(
      `SELECT id, name, email, phone, job_type, urgency, status, description,
              address_text, preferred_times, consent_at, handled_at,
              converted_user_id, created_at, spam_reason
         FROM enquiries WHERE id = ?`,
    )
    .bind(id)
    .first<{
      id: string;
      name: string;
      email: string;
      phone: string | null;
      job_type: string | null;
      urgency: string;
      status: string;
      description: string | null;
      address_text: string | null;
      preferred_times: string | null;
      consent_at: number | null;
      handled_at: number | null;
      converted_user_id: string | null;
      created_at: number;
      spam_reason: string | null;
    }>();
  if (!e) notFound();

  const client = await d
    .prepare(
      `SELECT id, name, email FROM users
        WHERE role = 'client' AND (id = ?1 OR LOWER(email) = LOWER(?2))
        LIMIT 1`,
    )
    .bind(e.converted_user_id ?? "", e.email)
    .first<{ id: string; name: string | null; email: string }>();

  const here = `/admin/enquiries/${e.id}`;
  // C6-05 / A3-06: what they sent with it.
  const { results: files } = await d
    .prepare("SELECT id, kind, mime, caption, tag, client_visible, owner_user_id, created_at FROM media WHERE enquiry_id = ? AND upload_state = 'complete' ORDER BY created_at")
    .bind(e.id)
    .all<JobMedia>();
  const { results: jobsFrom } = await d
    .prepare("SELECT id, name, status FROM jobs WHERE user_id = ? ORDER BY created_at DESC LIMIT 5")
    .bind(client?.id ?? "")
    .all<{ id: string; name: string; status: string }>();
  const isNew = e.status === "new";

  return (
    <div className="stack">
      <Link className="backlink" href={`/admin/enquiries?status=${e.spam_reason ? "spam" : e.status}`}>
        <span aria-hidden="true">&larr;</span> Back to enquiries
      </Link>

      <div>
        <h1>{e.name}</h1>
        <p className="muted">
          Sent {formatDateLong(e.created_at)}
          {e.handled_at ? ` · handled ${formatDateLong(e.handled_at)}` : ""}
        </p>
        <div className="btn-row">
          {e.spam_reason ? (
            <span className="pill pill-cancelled"><span aria-hidden="true">✕</span>Spam</span>
          ) : (
            <EnquiryPill status={e.status} />
          )}
          {e.urgency === "emergency" && (
            <span className="pill pill-cancelled">
              <span aria-hidden="true">▲</span>Emergency
            </span>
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

      {/* A3-10 */}
      {e.spam_reason && (
        <div className="msg msg-error" role="status">
          <strong>Spam.</strong>{" "}
          {e.spam_reason === "Marked as spam by the office"
            ? "Marked as spam by the office."
            : `Caught by the spam check: ${e.spam_reason}. It sent no emails and any files were not kept.`}
          <form method="post" action="/api/admin/enquiries/spam" style={{ marginTop: "0.5rem" }}>
            <input type="hidden" name="enquiry_id" value={e.id} />
            <input type="hidden" name="action" value="clear" />
            <button className="btn btn-secondary" type="submit">Not spam</button>
          </form>
        </div>
      )}

      <div className="card stack">
        <h2>Who sent it</h2>
        <dl className="readout readout-grid">
          <div>
            <dt>Email</dt>
            <dd>
              <a href={`mailto:${e.email}`}>{e.email}</a>
            </dd>
          </div>
          <div>
            <dt>Phone</dt>
            <dd>
              {e.phone ? (
                <a href={`tel:${e.phone.replace(/\s+/g, "")}`}>{e.phone}</a>
              ) : (
                <span className="muted">Not given</span>
              )}
            </dd>
          </div>
          <div>
            <dt>Account</dt>
            <dd>
              {client ? (
                <Link href={`/admin/users/${client.id}`}>
                  {client.name ?? client.email}
                </Link>
              ) : (
                <span className="muted">Not a client</span>
              )}
            </dd>
          </div>
        </dl>
      </div>

      <div className="card stack">
        <h2>What they asked</h2>
        <dl className="readout">
          <div>
            <dt>Job type</dt>
            <dd>{e.job_type || <span className="muted">Not said</span>}</dd>
          </div>
          <div>
            <dt>Description</dt>
            <dd>
              {e.description ? (
                <span className="prose-value">{e.description}</span>
              ) : (
                <span className="muted">Nothing written</span>
              )}
            </dd>
          </div>
          <div>
            <dt>Address</dt>
            <dd>
              {e.address_text ? (
                <span className="prose-value">{e.address_text}</span>
              ) : (
                <span className="muted">Not given</span>
              )}
            </dd>
          </div>
          <div>
            <dt>When would suit them</dt>
            <dd>
              {e.preferred_times || <span className="muted">Not said</span>}
            </dd>
          </div>
          <div>
            <dt>Consent to store these details</dt>
            <dd>
              {e.consent_at ? (
                formatDateLong(e.consent_at)
              ) : (
                <span className="muted">Not recorded</span>
              )}
            </dd>
          </div>
        </dl>
      </div>

      <div className="card stack">
        <h2>Photos and video</h2>
        <JobMediaGrid media={files ?? []} empty="Nothing attached." />
      </div>

      <div className="card stack">
        <h2>Deal with it</h2>
        <p className="muted">
          Convert it into a job to send them a proposal: if they have no account, a client record is made for them
          (non-member), and everything carries over if they join later.
        </p>
        {e.converted_user_id ? (
          <p className="msg msg-ok">Already converted into a job (below). Create another from the client&apos;s record if needed.</p>
        ) : (
          <form method="post" action="/api/admin/enquiries/convert">
            <input type="hidden" name="enquiry_id" value={e.id} />
            <button className="btn btn-primary" type="submit">Convert to a job</button>
          </form>
        )}
        {(jobsFrom ?? []).length > 0 && (
          <p className="muted">
            Jobs for this person: {(jobsFrom ?? []).map((j, i) => (
              <span key={j.id}>{i ? ", " : ""}<Link className="mono" href={`/admin/jobs/${j.id}`}>{j.name}</Link></span>
            ))}
          </p>
        )}
        <div className="btn-row">
          <form method="post" action="/api/admin/enquiries/invite">
            <input type="hidden" name="enquiry_id" value={e.id} />
            <button className="btn btn-secondary" type="submit">Invite them to join</button>
          </form>
          <a className="btn btn-primary" href={`mailto:${e.email}`}>
            Reply by email
          </a>
          <form method="post" action="/api/admin/enquiries/handled">
            <input type="hidden" name="enquiry_id" value={e.id} />
            <input type="hidden" name="return_to" value={here} />
            {!isNew && <input type="hidden" name="status" value="new" />}
            <button className="btn btn-secondary" type="submit">
              {isNew ? "Mark as handled" : "Put back as new"}
            </button>
          </form>
          {!e.spam_reason && (
            <form method="post" action="/api/admin/enquiries/spam">
              <input type="hidden" name="enquiry_id" value={e.id} />
              <button className="btn btn-secondary" type="submit">Mark as spam</button>
            </form>
          )}
        </div>
        {/* A3-10: delete for good, behind a second click. */}
        <details>
          <summary className="btn btn-secondary">Delete enquiry…</summary>
          <form method="post" action="/api/admin/enquiries/delete" style={{ marginTop: "0.75rem" }}>
            <input type="hidden" name="enquiry_id" value={e.id} />
            {e.spam_reason && <input type="hidden" name="from" value="spam" />}
            <p>Delete this enquiry and its files for good? This cannot be undone. Any job already made from it stays.</p>
            <button className="btn btn-danger" type="submit">Yes, delete it</button>
          </form>
        </details>
      </div>
    </div>
  );
}

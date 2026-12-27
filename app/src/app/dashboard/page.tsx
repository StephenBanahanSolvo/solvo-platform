import { TERMS_VERSION } from "@/lib/terms";
import { audit } from "@/lib/audit";
import { userById } from "@/lib/auth";
import { onClientSide, staffHome } from "@/lib/side";
import Link from "next/link";
import { redirect } from "next/navigation";
import StatusPill from "@/components/StatusPill";
import { currentUser } from "@/lib/auth";
import { isOffice, isStaff, isTechnician } from "@/lib/authz";
import { formatDateLong } from "@/lib/availability";
import { mediaSummary } from "@/lib/format";
import { creditState } from "@/lib/credit";
import { waiverAllowance, waiversLeft } from "@/lib/callout";
import { db, now } from "@/lib/db";
import { canUseEmergency, eur, eurExact, rates } from "@/lib/rates";
import UrgentContact from "@/components/UrgentContact";
import { loadJob } from "@/lib/jobview";
import { bill, materials } from "@/lib/bill";
import { stripeReady } from "@/lib/stripe";
import ScheduleWork from "@/components/ScheduleWork";

export const dynamic = "force-dynamic";
export const metadata = { title: "My dashboard" };

/**
 * C3: the member's home. Customer number, the next job, alerts for anything
 * that needs them, "Schedule work" as the primary action, links to
 * everything. Credit balance (C3-01) arrives with the credit ledger; the
 * emergency button (C3-05) with C20.
 */
export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{ welcome?: string; cancelled?: string; resent?: string; denied?: string; as?: string }>;
}) {
  const viewer = await currentUser();
  if (!viewer) redirect("/login");
  const { welcome, cancelled, resent, denied, as } = await searchParams;
  // A4-15: the office can see a client's dashboard as the client sees it, read-only.
  const seen = as && isOffice(viewer) ? await userById(as) : null;
  const preview = !!seen && seen.id !== viewer.id;
  if (preview) await audit(viewer, "user", seen!.id, "see_as_client", { page: "dashboard" });
  const user = preview ? seen! : viewer;
  // B-26: staff land on their own side unless they switched to their client side (B-27).
  if (!preview && isStaff(user) && !(await onClientSide(user))) redirect(staffHome(user));
  const d = await db();

  const [property, next, proposals, drafts] = await Promise.all([
    d
      .prepare("SELECT id, label, address_text FROM properties WHERE user_id = ? ORDER BY created_at LIMIT 1")
      .bind(user.id)
      .first<{ id: string; label: string; address_text: string | null }>(),
    d
      .prepare(
        `SELECT id, name, status, /* C14-19: the next visit still to come */ COALESCE(
                (SELECT MIN(v.start) FROM job_visits v
                  WHERE v.job_id = jobs.id AND v.status = 'booked' AND v.start + v.duration_min * 60 > unixepoch()
                    AND COALESCE(jobs.confirmed_start, jobs.proposed_start) + COALESCE(jobs.duration_min, 60) * 60 <= unixepoch()),
                COALESCE(confirmed_start, proposed_start)) AS start
           FROM jobs WHERE user_id = ? AND status IN ('Requested','Proposed','Confirmed','In progress','Under review')
            AND NOT (status = 'Proposed' AND changes_requested_at IS NULL)
          ORDER BY start IS NULL, start LIMIT 1`,
      )
      .bind(user.id)
      .first<{ id: string; name: string; status: string; start: number | null }>(),
    d
      .prepare(
        "SELECT id, name, response_deadline FROM jobs WHERE user_id = ? AND status = 'Proposed' AND changes_requested_at IS NULL ORDER BY response_deadline",
      )
      .bind(user.id)
      .all<{ id: string; name: string; response_deadline: number | null }>(),
    d.prepare("SELECT COUNT(*) AS n FROM jobs WHERE user_id = ? AND status = 'Draft'").bind(user.id).first<{ n: number }>(),
  ]);
  const media = property
    ? await d
        .prepare(
          `SELECT SUM(kind = 'photo') AS photos, SUM(kind = 'video') AS videos
             FROM media WHERE property_id = ? AND job_id IS NULL AND upload_state = 'complete'`,
        )
        .bind(property.id)
        .first<{ photos: number | null; videos: number | null }>()
    : null;
  const awaiting = proposals.results ?? [];
  // C3-06: a To pay alert for each invoiced job (stored "Completed"; BR-54 sends €0 bills straight to Paid).
  const invoiced =
    (await d.prepare("SELECT id FROM jobs WHERE user_id = ? AND status = 'Completed' ORDER BY released_at").bind(user.id).all<{ id: string }>()).results ?? [];
  const toPay = (
    await Promise.all(
      invoiced.map(async ({ id }) => {
        const full = await loadJob(id, { forClient: true });
        return full ? { id, name: full.job.name, due: bill(full, await materials(id)).due } : null;
      }),
    )
  ).filter((x): x is { id: string; name: string; due: number } => !!x && x.due > 0);
  const canPay = toPay.length > 0 && (await stripeReady());
  const signupStep = (await d.prepare("SELECT signup_step FROM users WHERE id = ?").bind(user.id).first<{ signup_step: number }>())?.signup_step ?? 5;
  const credit = user.is_member ? await creditState(user.id) : null;
  const left = user.is_member ? await waiversLeft(user.id, now()) : 0;
  const allowance = await waiverAllowance();
  const r = await rates();
  const staff = isOffice(user) || isTechnician(user);
  const emergencyOk = canUseEmergency(r, user);
  // BR-48: a client who is neither a member nor waiting for their first payment.
  const free = !staff && !user.is_member && !user.membership_requested_at && signupStep >= 3;
  const [todo, gallery, docs] = await Promise.all([
    d.prepare("SELECT COUNT(*) AS n FROM todo_items WHERE user_id = ? AND done_at IS NULL").bind(user.id).first<{ n: number }>(),
    d
      .prepare(
        `SELECT COUNT(*) AS n FROM media m JOIN jobs j ON j.id = m.job_id
          WHERE j.user_id = ? AND m.upload_state = 'complete' AND m.client_visible = 1 AND m.kind IN ('photo','video')`,
      )
      .bind(user.id)
      .first<{ n: number }>(),
    // C10-06: visible stored documents plus one job report per released job.
    d
      .prepare(
        `SELECT (SELECT COUNT(*) FROM documents WHERE user_id = ?1 AND client_visible = 1)
              + (SELECT COUNT(*) FROM jobs WHERE user_id = ?1 AND status IN ('Completed','Paid')) AS n`,
      )
      .bind(user.id)
      .first<{ n: number }>(),
  ]);
  const todoN = todo?.n ?? 0;
  const galleryN = gallery?.n ?? 0;
  const docN = docs?.n ?? 0;

  /*
   * C3-09: alerts (approve, to pay), Next job, then seven compact cards (three
   * across on a laptop, two on a phone),
   * then Why join and the urgent-email option for free accounts.
   */
  const body = (
    <div className="stack">
      {/* C5-08: the old Welcome step, as a one-time note. */}
      {welcome && !preview && (
        <div className="msg msg-ok" role="status">
          {user.is_member ? (
            <><strong>Welcome to Solvo Plus.</strong> Your credit and free call-outs are ready to use.</>
          ) : user.membership_requested_at ? (
            <><strong>Welcome to Solvo.</strong> Steve will be in touch about your first Solvo Plus payment; until then your free account works as normal.</>
          ) : (
            <><strong>Welcome to Solvo.</strong> When something needs doing, use Schedule work. You can also tell us about your house under Your house.</>
          )}
        </div>
      )}
      {cancelled && <div className="msg msg-ok" role="status">The job has been cancelled and the time is free again.</div>}
      {denied && <div className="msg msg-info" role="status">That area is for Solvo staff only, so we have brought you back to your dashboard.</div>}
      {resent && <div className="msg msg-ok" role="status">We have sent the confirmation email again. Please check your inbox.</div>}

      <div className="section-head center">
        <div>
          <h1>Hello{user.name ? `, ${user.name.split(" ")[0]}` : ""}</h1>
          <p className="muted" style={{ marginBottom: 0 }}>
            {user.client_code && (
              <>
                Customer number <span className="mono">{user.client_code}</span> ·{" "}
              </>
            )}
            {staff
              ? "Staff"
              : user.is_member
                ? "Solvo Plus"
                : user.membership_requested_at
                  ? "Solvo Plus starts when your first payment arrives."
                  : "Solvo Free"}
            {credit && (
              <>
                {" · "}
                <Link href="/account">
                  {eurExact(credit.available)} to spend, {left} of {allowance} free call-outs left
                </Link>
              </>
            )}
          </p>
        </div>
        <div className="btn-row">
          <ScheduleWork drafts={drafts?.n ?? 0} large />
          {emergencyOk && (
            <Link className="btn btn-danger" href="/emergency"><span aria-hidden="true">▲</span> Emergency</Link>
          )}
        </div>
      </div>

      {staff && (
        <div className="msg msg-info">
          You are signed in as staff. {isOffice(user) ? <Link href="/admin">Go to the office side</Link> : <Link href="/work">Go to your work</Link>}.
        </div>
      )}

      {/* X-19: accounts that have not accepted the current terms are asked once, here. */}
      {!staff && user.terms_version !== TERMS_VERSION && (
        <div className="msg msg-info" role="status">
          <p style={{ marginBottom: "0.6rem" }}>
            Please read and accept our{" "}
            <a href="/terms" target="_blank" rel="noopener noreferrer">terms and conditions</a> (version {TERMS_VERSION}).
          </p>
          <form method="post" action="/api/account/terms">
            <button className="btn btn-secondary" type="submit">Accept the terms</button>
          </form>
        </div>
      )}

      {/* Staff are not homeowners joining; never ask them to finish joining. */}
      {!staff && signupStep === 2 && (
        <div className="msg msg-info" role="status">
          Add your property to finish setting up your account. <Link href="/join?step=2">Carry on</Link>.
        </div>
      )}
      {!staff && signupStep === 4 && !user.is_member && !user.membership_requested_at && (
        <div className="msg msg-info" role="status">
          You started adding Solvo Plus. <Link href="/join?step=4">Carry on to payment</Link>, or carry on with your free account.
        </div>
      )}

      {!user.email_verified_at && (
        <div className="msg msg-info" role="status">
          <p style={{ marginBottom: "0.6rem" }}>
            Please confirm your email address using the link we sent you. Until you do, you may not receive proposals and
            confirmations.
          </p>
          <form method="post" action="/api/auth/resend-verification">
            <button className="btn btn-secondary" type="submit">Send the confirmation email again</button>
          </form>
        </div>
      )}

      {awaiting.length > 0 && (
        <section className="card alert-card alert-approve" aria-labelledby="needs">
          <div>
          <h2 id="needs">Needs your approval</h2>
          <ul className="plain-list">
            {awaiting.map((p) => (
              <li key={p.id}>
                <Link href={`/jobs/${p.id}${preview ? "?preview=1" : ""}`} className="mono" data-preview-ok>{p.name}</Link>
                {p.response_deadline ? <span className="muted"> — answer by {formatDateLong(p.response_deadline)}</span> : null}
              </li>
            ))}
          </ul>
          </div>
          {awaiting.length === 1 && (
            <Link className="btn btn-primary" href={`/jobs/${awaiting[0].id}${preview ? "?preview=1" : ""}`} data-preview-ok>
              Review the proposal
            </Link>
          )}
        </section>
      )}

      {toPay.map((t) => (
        <section key={t.id} className="card alert-card alert-pay" aria-labelledby={`pay-${t.id}`}>
          <div>
            <h2 id={`pay-${t.id}`}>To pay: {eurExact(t.due)}</h2>
            <p className="muted" style={{ marginBottom: 0 }}>
              For <Link href={`/jobs/${t.id}${preview ? "?preview=1" : ""}`} className="mono" data-preview-ok>{t.name}</Link>. Bank transfer or cash
              also work (IBAN and reference available upon request).
            </p>
          </div>
          {canPay ? (
            <form method="post" action="/api/stripe/checkout">
              <input type="hidden" name="kind" value="bill" />
              <input type="hidden" name="job_id" value={t.id} />
              <button className="btn btn-primary" type="submit">Pay now</button>
            </form>
          ) : (
            <Link className="btn btn-primary" href={`/jobs/${t.id}#pay`}>View the bill</Link>
          )}
        </section>
      ))}

      {/* C3-09: Next job across the full width (leaving out a job already in an alert). */}
      <section className="card next-job" aria-labelledby="next-h">
        <h2 id="next-h">Next job</h2>
        {next ? (
          <p className="next-job-line">
            <Link href={`/jobs/${next.id}${preview ? "?preview=1" : ""}`} className="mono" data-preview-ok>{next.name}</Link>
            <span className="muted">{next.start && next.status !== "Requested" ? formatDateLong(next.start) : "Date pending"}</span>
            <StatusPill status={next.status} client />
          </p>
        ) : (
          <p className="muted">{awaiting.length || toPay.length ? "Nothing else booked." : "Nothing booked. Use Schedule work to ask for something."}</p>
        )}
        <p className="btn-row" style={{ marginBottom: 0 }}>
          <Link href="/jobs">Upcoming work</Link>
          <Link href="/jobs/history">Work history</Link>
          {(drafts?.n ?? 0) > 0 && <Link href="/jobs/drafts">Drafts ({drafts!.n})</Link>}
        </p>
      </section>

      {/* C3-09: one Your house card holds the house's own pages; everything else is in the header. */}
      <section className="card house-card" aria-labelledby="house-h">
        <Link href="/house" className="house-card-head">
          <h2 id="house-h">Your house</h2>
          <p className="muted" style={{ marginBottom: 0 }}>
            {property?.address_text ? property.address_text.split("\n")[0] : "No address added yet."} · {mediaSummary(media?.photos ?? 0, media?.videos ?? 0)}
          </p>
        </Link>
        <div className="house-card-links">
          <Link href="/todo">
            <strong>Maintenance list</strong>
            <span className="muted">{todoN ? `${todoN} thing${todoN === 1 ? "" : "s"} to get done` : "Nothing on it yet"}</span>
          </Link>
          <Link href="/gallery">
            <strong>Photos and documents</strong>
            <span className="muted">
              {galleryN || docN
                ? [galleryN ? `${galleryN} photo${galleryN === 1 ? "" : "s"} and video${galleryN === 1 ? "" : "s"}` : "", docN ? `${docN} document${docN === 1 ? "" : "s"}` : ""].filter(Boolean).join(", ")
                : "From your jobs, and your own"}
            </span>
          </Link>
        </div>
      </section>

      {/* C3-07: free accounts see Solvo Plus as one quiet card, never ahead of their own work. */}
      {free && (
        <section className="card plus-teaser" aria-labelledby="join-h">
          <h2 id="join-h">Lots of work, or several properties?</h2>
          <p>
            Solvo Plus is {eur(r.membershipPriceEur)} a month: lower rates, {eur(r.membershipCreditEur)} of work credit each
            month and {allowance} free call-outs.
          </p>
          <Link href="/join?step=3">See what Solvo Plus includes →</Link>
        </section>
      )}

      {free && !emergencyOk && <UrgentContact />}
    </div>
  );
  if (!preview) return body;
  return (
    <div className="stack">
      <div className="msg msg-info preview-banner" role="status">
        <strong>Seeing {user.name ?? user.email}&apos;s dashboard as they see it.</strong> Read-only: buttons are switched off.{" "}
        <Link href={`/admin/users/${user.id}`}>Back to their record</Link>
      </div>
      {/* Every form and button is disabled; links to their jobs open the same read-only view. */}
      <fieldset disabled className="preview-frame" data-preview-as={user.id}>
        {body}
      </fieldset>
    </div>
  );
}

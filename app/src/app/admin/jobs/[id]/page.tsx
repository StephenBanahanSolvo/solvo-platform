import Link from "next/link";
import JobName from "@/components/JobName";
import JobCharges from "@/components/JobCharges";
import Fold from "@/components/Fold";
import JobMediaGrid from "@/components/JobMediaGrid";
import JobTasks from "@/components/JobTasks";
import StaffMediaSelect from "@/components/StaffMediaSelect";
import ProposalLines, { type LineInit } from "@/components/ProposalLines";
import { calloutLine } from "@/lib/callout";
import { creditState } from "@/lib/credit";
import { PAYMENT_METHODS } from "@/lib/payment-methods";
import StatusPill from "@/components/StatusPill";
import { requireOfficePage, canSeeFinances } from "@/lib/authz";
import DocumentList from "@/components/DocumentList";
import DocumentUploader from "@/components/DocumentUploader";
import DocumentLinkForm from "@/components/DocumentLinkForm";
import VisitRows from "@/components/VisitRows";
import { listVisits, visitKey, visitWhen } from "@/lib/visits";
import { lengthText } from "@/lib/format";
import { documentMaxBytes, listDocuments } from "@/lib/documents";
import { getService } from "@/lib/services";
import { formatDateLong, lisbonDate, lisbonTime } from "@/lib/availability";
import { db, now, setting } from "@/lib/db";
import { loadJob } from "@/lib/jobview";
import { deadlineSettings, pricedTypes } from "@/lib/proposal";
import { markJobRead } from "@/lib/notify";
import { bill, materialPrice, materials } from "@/lib/bill";
import { billingGraceMinutes } from "@/lib/billing-time";
import { eurExact, lineAmount, rates, servicePrice } from "@/lib/rates";

export const dynamic = "force-dynamic";
export const metadata = { title: "Job" };

/** A2: one screen to review, propose, reschedule and follow any job. */
export default async function AdminJobPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string; open?: string }>;
}) {
  const me = await requireOfficePage();
  const { id } = await params;
  const { ok, error, open } = await searchParams;
  const full = await loadJob(id, { forClient: false });
  if (!full) {
    return (
      <div className="card empty">
        <p>That job does not exist.</p>
        <Link href="/admin/jobs">All jobs</Link>
      </div>
    );
  }
  const { job, client, property } = full;
  const money = canSeeFinances(me);
  const grace = await billingGraceMinutes();
  const maxMb = Math.round((await documentMaxBytes()) / 1024 / 1024);
  await markJobRead(me.id, id);
  const d = await db();
  // X-25: a client made from an enquiry who has not set a password yet.
  const acct = await d.prepare("SELECT password_hash = 'unclaimed' AS unclaimed, office_run FROM users WHERE id = ?").bind(job.user_id).first<{ unclaimed: number; office_run: number }>();
  // A4-18, BR-59: an account the office runs gets nothing from the app; the office records its answers.
  const officeRun = !!acct?.office_run;
  const notSetUp = !!acct?.unclaimed && !officeRun;

  const [{ types, overrides }, staffRes, eventsRes, dl, slot] = await Promise.all([
    pricedTypes(client),
    d
      .prepare("SELECT id, name, email, COALESCE(staff_role,'owner') AS staff_role FROM users WHERE role = 'admin' ORDER BY name")
      .all<{ id: string; name: string | null; email: string; staff_role: string }>(),
    d
      .prepare(
        `SELECT e.from_status, e.to_status, e.note, e.created_at, u.name
           FROM job_events e LEFT JOIN users u ON u.id = e.by_user_id
          WHERE e.job_id = ? ORDER BY e.created_at DESC, e.rowid DESC`,
      )
      .bind(id)
      .all<{ from_status: string | null; to_status: string; note: string | null; created_at: number; name: string | null }>(),
    deadlineSettings(),
    setting<number>("slot_minutes", 60),
  ]);
  const staff = staffRes.results ?? [];
  // A2-19: the estimated credit line when the client wants to use credit.
  const creditAvail = ["Draft", "Requested", "Proposed", "Confirmed"].includes(job.status) && money && job.use_credit && client.is_member ? (await creditState(client.id)).available : null;
  const billRow = await d.prepare("SELECT nif, name, is_company, contact_name FROM users WHERE id = ?").bind(client.id).first<{ nif: string | null; name: string | null; is_company: number; contact_name: string | null }>();
  const clientNif = billRow?.nif ?? null;
  // X-27: a company is billed in its own name, with the contact person beneath.
  const billTo = billRow?.is_company ? `${billRow.name}${billRow.contact_name ? ` (contact ${billRow.contact_name})` : ""}. ` : "";
  const mats = await materials(id);
  const b = bill(full, mats);
  const assigned = new Set(full.assignees.map((a) => a.id));

  const canPropose = ["Draft", "Requested", "Proposed", "Confirmed"].includes(job.status);
  const canEmergency = ["Draft", "Requested"].includes(job.status);
  const tasksEditable = ["Requested", "Proposed", "Confirmed", "In progress", "Under review"].includes(job.status);
  const canCancel = ["Requested", "Proposed", "Confirmed"].includes(job.status);

  const startDefault = job.proposed_start ?? job.requested_start;
  // A2-22, A2-23, C14-19: every visit of the job.
  const visits = await listVisits(job);
  const tNow = now();
  const futureExtra = visits.filter((v) => v.id && v.start > tNow);
  const agreed = visits.filter((v) => v.status === "booked");
  const pendingSet = visits.filter((v) => v.id && v.status === "proposed" && job.status !== "Proposed");
  const canMoreVisits = ["Confirmed", "In progress"].includes(job.status);
  const visitsWhen = (v: { start: number; duration_min: number }) =>
    visitWhen(v);
  // A2-15: a request made from a service starts with one fixed-price line at
  // this client's price (member discount, BR-51).
  const service = job.service_id ? await getService(job.service_id) : null;
  const serviceRate = service ? await rates() : null;
  // A2-16: start from one line. Existing lines when revising; the service's
  // fixed-price line (A2-15); otherwise the client's first requested type.
  const existing = full.lines.filter((l) => l.type_key !== "callout");
  const initialLines: LineInit[] =
    existing.length > 0
      ? existing.map((l) => ({
          type: l.type_key,
          desc: l.description ?? "",
          hours: l.hours,
          subtotal: l.mode === "quote" ? l.quote_eur : null,
          fixed: l.mode === "quote",
        }))
      : service && serviceRate
        ? [{
            type: full.types[0]?.key ?? types[0]?.key ?? "",
            desc: service.title,
            hours: null,
            subtotal: service.price_eur === null ? null : servicePrice(serviceRate, service.price_eur, !!client.is_member),
            fixed: true,
          }]
        : full.tasks.length
          ? // A2-18: one line per task, named after it.
            full.tasks.map((t) => ({ type: full.types[0]?.key ?? "", desc: t.name, hours: null, subtotal: null, fixed: false }))
          : [{ type: full.types[0]?.key ?? "", desc: "", hours: null, subtotal: null, fixed: false }];
  // The call-out this proposal will carry (BR-04, BR-43), for the running total.
  const co = canPropose ? await calloutLine(client, startDefault ?? now(), id) : null;
  const calloutPreview = {
    amount: co?.quote_eur ?? 0,
    label: co && co.quote_eur === 0 ? "Call-out (waived for Solvo Plus)" : "Call-out",
  };
  const overrideNote = Object.entries(overrides)
    .map(([k, v]) => `${k === "handyman" ? "handyman" : "plumbing and electrical"} at ${eurExact(v!)} an hour`)
    .join("; ");

  return (
    <div className="stack">
      <div>
        <Link className="backlink" href="/admin/jobs">
          <span aria-hidden="true">&larr;</span> Back to all jobs
        </Link>
        <h1><JobName name={job.name} /></h1>
        <div className="btn-row">
          <StatusPill status={job.status} />
          {job.is_emergency ? <span className="pill pill-cancelled"><span aria-hidden="true">▲</span>Emergency</span> : null}
          {job.changes_requested_at ? <span className="pill pill-requested"><span aria-hidden="true">✎</span>Client asked for changes</span> : null}
          {["Confirmed", "In progress", "Under review"].includes(job.status) && (
            <Link className="btn btn-secondary" href={`/work/${id}`}>On-site view</Link>
          )}
          {/* A4-15: the job exactly as the client sees it, read-only. */}
          <Link className="btn btn-secondary" href={`/jobs/${id}?preview=1`}>See as client</Link>
        </div>
      </div>

      {job.status === "Cancelled" && (
        <p className="msg msg-info">
          {/* J-07: reason and who started it. */}
          Cancelled{job.cancelled_at ? ` ${formatDateLong(job.cancelled_at)}` : ""}: {job.cancel_reason ?? "no reason recorded"}
          {job.cancel_initiator ? ` (by the ${job.cancel_initiator === "system" ? "system" : job.cancel_initiator})` : ""}.
        </p>
      )}
      {notSetUp && (
        <p className="msg msg-info">
          The client hasn&apos;t set up their account yet, so they can&apos;t see this job in the app. Emails to them include a link to set a
          password; if they haven&apos;t answered, remind them on WhatsApp to look for it.
        </p>
      )}
      {officeRun && (
        <p className="msg msg-info">
          This client&apos;s account is office-run: the app sends them nothing about this job, so tell them yourself.{" "}
          <Link href={`/admin/users/${job.user_id}`}>Open their record</Link> to hand the account over.
        </p>
      )}
      {job.prepaid_eur != null && (
        <p className="msg msg-info">
          Paid in advance{money ? `: ${eurExact(job.prepaid_eur)} by ${job.prepaid_method ?? "—"}` : ""}
          {job.prepaid_at ? `, recorded ${formatDateLong(job.prepaid_at)}` : ""}. The app emails the client nothing about this job; they
          see it on their job page.
        </p>
      )}
      {ok && <div className="msg msg-ok" role="status">{ok}</div>}
      {error && <div className="msg msg-error" role="alert">{error}</div>}

      {/* A4-18, A2-28: the office records a client's agreement to the estimate. */}
      {job.status === "Proposed" && job.proposed_start && (
        <form method="post" action={`/api/admin/jobs/${id}/agree`} className="card stack">
          <h2>Has the client agreed?</h2>
          <p className="muted">
            If they agreed the estimate and the time ({formatDateLong(job.proposed_start)}) by phone or in person, book it now.
            {officeRun
              ? " The job history records that you marked it."
              : " They are sent the booking and the calendar invitation, as if they had approved it, and the job history records that you marked it."}
          </p>
          {!officeRun && (
            <label className="check">
              <input type="checkbox" name="confirm" value="1" required /> The client agreed this estimate and time with me
            </label>
          )}
          <div>
            <button className="btn btn-primary" type="submit">Mark as agreed and book</button>
          </div>
        </form>
      )}

      {/* A2-23, C14-19: the visits of a booked job, and more visits for the client to approve. */}
      {canMoreVisits && (
        <section className="card stack" id="visits">
          <h2>Visits</h2>
          <ul className="visit-list">
            {visits.filter((v) => !v.replaces).map((v, i, shown) => {
              const key = visitKey(v);
              const move = visits.find((m) => m.replaces === key);
              const later = shown.some((w) => w.status === "booked" && w.start > v.start);
              return (
                <li key={key} className="visit-item">
                  <strong>Visit {i + 1}</strong>
                  <span>{visitsWhen(v)}</span>
                  {v.status === "proposed" ? (
                    <span className="pill pill-proposed">Waiting for the client</span>
                  ) : v.done ? (
                    <span className="pill pill-completed">Done</span>
                  ) : (
                    <span className="pill pill-confirmed">Booked</span>
                  )}
                  {move && (
                    <span className="visit-move muted">
                      Moving to {visitsWhen(move)}, waiting for the client
                    </span>
                  )}
                  {/* A2-24: move a booked visit still to come. */}
                  {v.status === "booked" && v.start > tNow && (
                    <details className="visit-move-form">
                      <summary className="btn btn-secondary btn-small">Move this visit…</summary>
                      <form method="post" action={`/api/admin/jobs/${id}/visits`} className="stack" style={{ paddingTop: "0.5rem" }}>
                        <input type="hidden" name="action" value="move" />
                        <input type="hidden" name="visit" value={key} />
                        <div className="inline-fields">
                          <div className="field">
                            <label htmlFor={`md-${key}`}>New date</label>
                            <input id={`md-${key}`} name="move_date" type="date" required defaultValue={lisbonDate(v.start)} />
                          </div>
                          <div className="field">
                            <label htmlFor={`mt-${key}`}>Start</label>
                            <input id={`mt-${key}`} name="move_time" type="time" required step={900} defaultValue={lisbonTime(v.start)} />
                          </div>
                          <div className="field">
                            <label htmlFor={`ml-${key}`}>Length (minutes)</label>
                            <input id={`ml-${key}`} name="move_len" type="number" min={15} max={1440} step={15} required defaultValue={v.duration_min} />
                          </div>
                        </div>
                        {later && (
                          <label className="checkbox">
                            <input type="checkbox" name="shift_later" value="1" />
                            <span>Move the later visits by the same amount</span>
                          </label>
                        )}
                        <div className="field">
                          <label htmlFor={`mn-${key}`}>Note to the client (optional)</label>
                          <textarea id={`mn-${key}`} name="move_note" rows={2} maxLength={3000} placeholder="Why the time changes" />
                        </div>
                        <label className="checkbox">
                          <input type="checkbox" name="order_ok" value="1" />
                          <span>Move anyway if the visits change order or come closer together</span>
                        </label>
                        <label className="checkbox">
                          <input type="checkbox" name="clash_ok" value="1" />
                          <span>Send anyway if the new time clashes with another job or blocked time</span>
                        </label>
                        <p className="hint muted">
                          The client approves the new time. Until then the visit stays booked at its current time. If you have
                          already agreed the new time with the client, book it now: they are told and sent the calendar invitation,
                          not asked.
                        </p>
                        <div className="btn-row">
                          <button className="btn btn-primary" type="submit">Send the new time to the client</button>
                          <button className="btn btn-secondary" type="submit" name="agreed" value="1">Book it now, agreed with the client</button>
                        </div>
                      </form>
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
          {pendingSet.length > 0 && (
            <div className={job.visits_changes_at ? "msg msg-info" : "muted"}>
              {job.visits_changes_at ? (
                <>
                  <strong>The client asked for changes to the proposed visits</strong>
                  {job.visits_changes_note ? `: “${job.visits_changes_note}”` : "."} Change them below and send again, or withdraw them.
                </>
              ) : (
                <>
                  {pendingSet.length === 1 ? "1 change waits" : `${pendingSet.length} changes wait`} for the client&apos;s answer
                  {job.visits_deadline ? `, due by ${formatDateLong(job.visits_deadline)}` : ""}.
                  {full.pendingLines.length > 0 && money
                    ? ` Extra work proposed with them: ${eurExact(full.pendingLines.reduce((m, l) => m + lineAmount(l), 0))}.`
                    : ""}
                </>
              )}
              <div className="btn-row" style={{ marginTop: "0.5rem" }}>
                {/* A2-26: the client already agreed these times in person or by phone. */}
                <form method="post" action={`/api/admin/jobs/${id}/visits`}>
                  <input type="hidden" name="action" value="agree" />
                  <button className="btn btn-primary" type="submit">Book them now, agreed with the client</button>
                </form>
                <form method="post" action={`/api/admin/jobs/${id}/visits`}>
                  <input type="hidden" name="action" value="withdraw" />
                  <button className="btn btn-secondary" type="submit">Withdraw the proposed changes</button>
                </form>
              </div>
            </div>
          )}
          <Fold title="Propose more visits" level={3} open={open === "visits" || !!job.visits_changes_at}>
            <form method="post" action={`/api/admin/jobs/${id}/visits`} className="stack">
              <input type="hidden" name="action" value="propose" />
              <p className="hint muted">
                For work that needs more days. The client is emailed and approves, declines or asks for changes; the visits
                already agreed stay booked whatever they decide.{pendingSet.length ? " These join the visits already waiting for an answer." : ""} If
                you have already agreed the dates with the client in person or by phone, book them now instead: the client is
                told and sent calendar invitations, not asked to approve.
              </p>
              <VisitRows slot={slot} startNumber={visits.filter((v) => !v.replaces).length + 1} initial={[]} minRows={1} />
              <div className="field">
                <label htmlFor="visits_note">Note to the client</label>
                <textarea id="visits_note" name="visits_note" rows={3} maxLength={3000} placeholder="Why the extra visits are needed" defaultValue={job.visits_note ?? ""} />
              </div>
              <details className="doc-actions">
                <summary>Add extra work to the estimate (optional)</summary>
                <div className="stack" style={{ paddingTop: "0.5rem" }}>
                  <ProposalLines
                    types={types.map((t) => ({ key: t.key, label: t.label, rate: t.rate }))}
                    initial={[{ type: "", desc: "", hours: null, subtotal: null, fixed: false }]}
                    callout={{ amount: 0, label: "" }}
                    materialsEstimate={null}
                    showMoney={money}
                    hideMaterials
                    idPrefix="extra_"
                    totalLabel="Extra work"
                    footer={null}
                  />
                </div>
              </details>
              <label className="checkbox">
                <input type="checkbox" name="clash_ok" value="1" />
                <span>Send anyway if a visit clashes with another job or blocked time</span>
              </label>
              <div className="btn-row">
                <button className="btn btn-primary" type="submit">Send to the client for approval</button>
                <button className="btn btn-secondary" type="submit" name="agreed" value="1">Book now, agreed with the client</button>
              </div>
            </form>
          </Fold>
        </section>
      )}

      {/* A2-20: next step first. */}
      {canPropose ? (
        <form method="post" action={`/api/admin/jobs/${id}/propose`} className="card" id="proposal">
          <h2>{job.status === "Confirmed" ? "Reschedule (sends a new proposal)" : job.status === "Proposed" ? "Revise the proposal" : "Proposal"}</h2>
          {job.status === "Proposed" && job.response_deadline && (
            <p className="muted">Sent {job.proposed_at ? formatDateLong(job.proposed_at) : ""}. The client must answer by {formatDateLong(job.response_deadline)}.</p>
          )}
          <h3 style={{ marginTop: "0.25rem" }}>Visits</h3>
          <p className="hint muted">
            One visit, or several on different days for longer work. The client sees every visit and approves them together;
            each is held in your calendar until they answer (A2-22).
            {job.status === "Confirmed" && pendingSet.length > 0
              ? " The extra visits still waiting for the client are not included: sending this withdraws them."
              : ""}
          </p>
          <VisitRows
            slot={slot}
            first={{
              date: startDefault ? lisbonDate(startDefault) : "",
              time: startDefault ? lisbonTime(startDefault) : "09:00",
              len: job.duration_min ?? slot,
            }}
            initial={(job.status === "Confirmed" ? futureExtra.filter((v) => v.status !== "proposed") : futureExtra.filter((v) => v.status === "proposed")).map((v) => ({
              date: lisbonDate(v.start),
              time: lisbonTime(v.start),
              len: v.duration_min,
            }))}
          />

          <h3 style={{ marginTop: "1rem" }}>Line items</h3>
          <p className="hint muted">
            One line per piece of work. Hourly types fill the subtotal from this client&apos;s rate × hours; type a different
            subtotal to make it a fixed price. Tiling, carpentry and other are always a fixed price. The call-out is added
            for you, and waived for members within their monthly allowance.
            {overrideNote ? ` This client has a rate override: ${overrideNote}.` : ""}
          </p>
          <ProposalLines
            types={types.map((t) => ({ key: t.key, label: t.label, rate: t.rate }))}
            initial={initialLines}
            callout={calloutPreview}
            materialsEstimate={job.materials_estimate_eur}
            showMoney={money}
            credit={creditAvail}
            footer={
              <div className="btn-row proposal-actions">
                <button className="btn btn-primary" type="submit" name="action" value="propose">
                  {job.status === "Confirmed" ? "Send new proposal" : job.status === "Proposed" ? "Send revised proposal" : "Send proposal"}
                </button>
                {money && (job.status === "Draft" || job.status === "Requested") && (
                  <button className="btn btn-secondary" type="submit" name="action" value="prepaid">
                    Book as paid in advance
                  </button>
                )}
                {canEmergency && (
                  <button className="btn btn-danger" type="submit" name="action" value="emergency">
                    Emergency: confirm now at emergency rates
                  </button>
                )}
              </div>
            }
          >
            <div className="field">
              <label htmlFor="proposal_note">Note to the client</label>
              <textarea id="proposal_note" name="proposal_note" rows={3} defaultValue={job.proposal_note ?? ""} />
            </div>

            <div className="field">
              <label htmlFor="deadline">Response deadline (optional)</label>
              <p className="hint">
                Leave blank for the rule: {dl.cutoffHours} hours before the start. For a visit sooner than that, the
                client can answer up to the start time unless you set an earlier deadline here.
              </p>
              <input id="deadline" name="deadline" type="datetime-local" />
            </div>

            <fieldset>
              <legend>Assign to</legend>
              <div className="choice-grid">
                {staff.map((s) => (
                  <label key={s.id} className="checkbox">
                    <input type="checkbox" name="assignees" value={s.id} defaultChecked={assigned.has(s.id) || (staff.length === 1 && !assigned.size)} />
                    <span>
                      {s.name ?? s.email} <span className="muted">· {s.staff_role}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            {/* A2-29: the client paid before the work; book it with no proposal and no email. */}
            {money && (job.status === "Draft" || job.status === "Requested") && (
              <fieldset id="prepaid">
                <legend>Already paid? (optional)</legend>
                <p className="hint muted">
                  Only for Book as paid in advance: the job is booked straight away, with no proposal, no call-out line and
                  no emails to the client. The amount paid is the price of the job: the client never has anything more to
                  pay. Photos and the report work as usual.
                </p>
                <div className="field">
                  <label htmlFor="prepaid_amount">Amount paid (€)</label>
                  <input id="prepaid_amount" name="prepaid_amount" inputMode="decimal" />
                </div>
                <div className="field">
                  <label htmlFor="prepaid_method">How they paid</label>
                  <select id="prepaid_method" name="prepaid_method" defaultValue="">
                    <option value="" disabled>Choose…</option>
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </div>
              </fieldset>
            )}

            <label className="checkbox">
              <input type="checkbox" name="clash_ok" value="1" />
              <span>Send anyway if the time clashes with another job or busy time</span>
            </label>
          </ProposalLines>
        </form>
      ) : null}

      {job.status === "Under review" && (
        <form method="post" action={`/api/admin/jobs/${id}/review`} className="card" id="review" encType="multipart/form-data">
          <h2>Check before the client sees it</h2>
          <p className="muted">
            Finished {job.finished_at ? formatDateLong(job.finished_at) : ""}, {Math.round(job.timer_seconds / 60)} minutes on the timer.
            Correct anything, then release the report and bill.
          </p>
          <div className="field">
            <label htmlFor="report">Report for the client</label>
            <textarea id="report" name="report" rows={5} defaultValue={job.report_text ?? ""} />
          </div>
          {money ? (
            <>
              {/* A2-27: the lines on the bill: change a type, hours or price, add work agreed on site, remove a line. */}
              <h3 style={{ marginTop: "1rem" }}>Lines on the bill</h3>
              {b.paidInAdvance && (
                <p className="msg msg-info">
                  Paid in advance: {eurExact(b.prepaid)}. That is the price of this job, so the client has {eurExact(0)} to pay
                  whatever these lines add up to. They record the work for you; the client sees the work and times, not prices.
                </p>
              )}
              <p className="hint muted">
                Hours are the hours worked, billed in quarter hours after {grace} minutes&apos; grace (BR-46). Change a line&apos;s type,
                hours or price, add a line for work agreed with the client on site (an extra task, say), or remove one. The client sees
                these lines on the invoice when you release it. The call-out stays as it is.
              </p>
              <ProposalLines
                types={[
                  ...types.map((t) => ({ key: t.key, label: t.label, rate: t.rate })),
                  // A type no longer in the settings stays choosable for the line that has it.
                  ...full.lines
                    .filter((l, i, all) => l.type_key !== "callout" && !types.some((t) => t.key === l.type_key) && all.findIndex((x) => x.type_key === l.type_key) === i)
                    .map((l) => ({ key: l.type_key, label: l.type_label, rate: l.mode === "hours" ? l.rate_eur : null })),
                ]}
                initial={full.lines
                  .filter((l) => l.type_key !== "callout")
                  .map((l) => ({
                    type: l.type_key,
                    desc: l.description ?? "",
                    hours: l.mode === "hours" ? (l.actual_hours ?? l.hours) : null,
                    subtotal: l.mode === "quote" ? l.quote_eur : null,
                    fixed: l.mode === "quote",
                    ref: l.id,
                  }))}
                callout={{ amount: full.lines.filter((l) => l.type_key === "callout").reduce((a, l) => a + (l.quote_eur ?? 0), 0), label: "Call-out" }}
                materialsEstimate={null}
                showMoney
                hideMaterials
                actual
                idPrefix="bill_"
                totalLabel="Labour and call-out"
                footer={null}
              />
            </>
          ) : full.lines.filter((l) => l.mode === "hours" && l.type_key !== "callout").map((l) => (
            <div className="field" key={l.id}>
              <label htmlFor={`actual_${l.id}`}>
                Actual hours: {l.type_label} (estimated {l.hours})
              </label>
              <p className="hint">Billed in quarter hours, rounded up after {grace} minutes&apos; grace (BR-46).</p>
              <input id={`actual_${l.id}`} name={`actual_${l.id}`} type="number" min="0" step="any" inputMode="decimal" defaultValue={l.actual_hours ?? l.hours ?? ""} style={{ width: "7rem" }} />
            </div>
          ))}
          {money && mats.map((m) => (
            <div className="field" key={m.id}>
              <label htmlFor={`margin_${m.id}`}>
                Margin on {m.quantity} × {m.description} (cost {eurExact(m.quantity * m.unit_cost_eur)})
              </label>
              <input id={`margin_${m.id}`} name={`margin_${m.id}`} type="number" min="0" step="0.5" defaultValue={m.margin_pct} style={{ width: "6rem" }} />
            </div>
          ))}
          {money && (
            <p>
              Last saved: labour {eurExact(b.labour)} + materials {eurExact(b.materials)} = <strong>{eurExact(b.work)}</strong>
              {b.paidInAdvance
                ? `. Paid in advance ${eurExact(b.prepaid)}: on release the job is marked paid, with ${eurExact(0)} to pay.`
                : job.use_credit && client.is_member ? " — the client's credit is applied on release." : "."}
            </p>
          )}
          {/* A2-30: the client already paid for this job, so release it as paid with no invoice. */}
          {money && !b.paidInAdvance && (
            <details id="already-paid">
              <summary>Already paid?</summary>
              <p className="hint muted">
                If the client has already paid you for this job, release it as paid: they get the report with the bill marked
                paid, and no invoice or Pay now. The total is the lines above ({eurExact(b.work)} as last saved); credit is not used.
              </p>
              <div className="field">
                <label htmlFor="paid_method">How they paid</label>
                <select id="paid_method" name="paid_method" defaultValue="">
                  <option value="" disabled>Choose…</option>
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="paid_receipt">Receipt PDF (optional, you can add it later)</label>
                <input id="paid_receipt" name="paid_receipt" type="file" accept="application/pdf" />
              </div>
              <button className="btn btn-secondary" type="submit" name="action" value="release_paid">Release as already paid</button>
            </details>
          )}
          <div className="btn-row">
            <button className="btn btn-secondary" type="submit" name="action" value="save">Save changes</button>
            <button className="btn btn-primary" type="submit" name="action" value="release">Release to the client</button>
            <button className="btn btn-secondary" type="submit" name="action" value="send_back">Send back to the technician</button>
          </div>
        </form>
      )}

      {job.status === "Paid" && !job.receipt_media_id && money && (
        <form method="post" action={`/api/admin/jobs/${id}/paid`} encType="multipart/form-data" className="card" id="paid">
          <h2>Add the receipt</h2>
          <p>Paid by {job.paid_method ?? "—"}{job.paid_at ? ` on ${formatDateLong(job.paid_at)}` : ""}. Upload the receipt PDF for the client (A6-10).</p>
          <p className="muted">{billTo ? `Bill to: ${billTo}` : ""}Client NIF: {clientNif ? <span className="mono">{clientNif}</span> : "not given"}.</p>
          <div className="field">
            <label htmlFor="receipt">Receipt PDF (recibo verde)</label>
            <input id="receipt" name="receipt" type="file" accept="application/pdf,.pdf" required />
          </div>
          <button className="btn btn-primary" type="submit">Add the receipt and send it</button>
        </form>
      )}

      {job.status === "Completed" && money && (
        <form method="post" action={`/api/admin/jobs/${id}/paid`} encType="multipart/form-data" className="card" id="paid">
          <h2>Mark as paid</h2>
          <p className="muted">{billTo ? `Bill to: ${billTo}` : ""}Client NIF: {clientNif ? <span className="mono">{clientNif}</span> : "not given"}.</p>
          <div className="inline-fields">
            <div className="field">
              <label htmlFor="method">Paid by</label>
              <select id="method" name="method" required defaultValue="">
                <option value="" disabled>Choose…</option>
                {["MB WAY", "Card", "Bank transfer", "Cash", "Multibanco", "Other"].map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="receipt">Receipt PDF (recibo verde)</label>
              <input id="receipt" name="receipt" type="file" accept="application/pdf,.pdf" required />
            </div>
          </div>
          <button className="btn btn-primary" type="submit">Mark paid and send the receipt</button>
        </form>
      )}

      <section className="card">
        <h2>Client&apos;s request</h2>
        {service && (
          <p>
            <span className="pill pill-requested">Service</span> Requested from the service <strong>{service.title}</strong>
            {service.price_eur !== null ? `, ${service.price_from ? "from " : ""}${eurExact(servicePrice(serviceRate!, service.price_eur, !!client.is_member))} for this client` : ", price on request"}
            {service.needs_visit ? " (site visit first)" : ""}.
          </p>
        )}
        <dl className="kv">
          <dt>Client</dt>
          <dd>
            <Link href={`/admin/users/${client.id}`}>{client.name ?? client.email}</Link>{" "}
            <span className="mono muted">{client.client_code}</span>
            <div className="muted">
              {client.email}
              {client.phone ? ` · ${client.phone}` : ""} · {client.is_member ? "Solvo Plus" : "Solvo Free"}
            </div>
          </dd>
          <dt>Property</dt>
          <dd style={{ whiteSpace: "pre-wrap" }}>{property ? `${property.label}: ${property.address_text ?? "no address"}` : "Not chosen"}</dd>
          <dt>Types</dt>
          <dd>{full.types.length ? full.types.map((t) => t.label).join(", ") : "—"}</dd>
          <dt>Preferred</dt>
          <dd>{job.requested_start ? formatDateLong(job.requested_start) : "—"}</dd>
          <dt>Client&apos;s guide</dt>
          <dd>{job.client_estimate_min ? (job.client_estimate_min >= 480 ? "A full day" : job.client_estimate_min >= 240 ? "Half a day" : `About ${job.client_estimate_min / 60} hour${job.client_estimate_min > 60 ? "s" : ""}`) : "Not sure"}</dd>
          <dt>At home</dt>
          <dd>{job.client_home ? "Yes" : "No"}</dd>
          <dt>Access</dt>
          <dd style={{ whiteSpace: "pre-wrap" }}>{job.access_override ?? property?.access_notes ?? "—"}</dd>
          {job.use_credit ? (
            <>
              <dt>Credit</dt>
              <dd>Wants to use Solvo Plus credit</dd>
            </>
          ) : null}
        </dl>
        <h3>Description</h3>
        <p style={{ whiteSpace: "pre-wrap" }}>{job.client_note ?? <span className="muted">No description written.</span>}</p>
        <h3>Photos, video and voice notes</h3>
        <JobMediaGrid media={full.media.filter((m) => !m.task_id)} showVisibility />
        {/* A2-21: the office can add, change or remove tasks, or split a job sent without them. */}
        {(full.tasks.length > 0 || tasksEditable) && (
          <div style={{ marginTop: "1rem" }}>
            <JobTasks
              jobId={id}
              tasks={full.tasks}
              media={full.media}
              mode="view"
              back={`/admin/jobs/${id}`}
              showVisibility
              showStatus={["In progress", "Under review", "Completed", "Paid"].includes(job.status)}
              staffEdit={tasksEditable}
            />
          </div>
        )}
        {/* A6-21: fix photos and videos before the invoice goes: tags, tasks, visibility, delete. */}
        {["Confirmed", "In progress", "Under review"].includes(job.status) && full.media.some((m) => m.owner_user_id !== client.id) && (
          <details className="collapse-card" id="media" style={{ marginTop: "1rem" }} open={open === "media"}>
            <summary>Change tags, tasks or visibility, or delete staff photos and videos</summary>
            <StaffMediaSelect
              jobId={id}
              media={full.media.filter((m) => m.owner_user_id !== client.id)}
              canUnflag
              tasks={full.tasks}
              back="admin"
            />
          </details>
        )}
      </section>


      <Fold title="Messages and internal notes" id="messages" count={full.messages.length || null}
        open={open === "messages" || ["Requested", "Proposed"].includes(job.status)}>
        {!full.messages.length ? (
          <p className="muted">No messages yet.</p>
        ) : (
          <ul className="stack" style={{ listStyle: "none", padding: 0 }}>
            {full.messages.map((m) => (
              <li key={m.id} className={m.visibility === "internal" ? "msg msg-info" : "msg"} style={{ borderColor: "var(--border)" }}>
                <strong>{m.author_name}</strong>{" "}
                <span className="muted">
                  {formatDateLong(m.created_at)}
                  {m.visibility === "internal" ? " · internal, client cannot see" : ""}
                  {m.kind === "change_request" ? " · asked for changes" : ""}
                  {m.kind === "reschedule_request" ? " · asked for a new time" : ""}
                  {m.kind === "info_request" ? " · question to client" : ""}
                </span>
                <p style={{ whiteSpace: "pre-wrap", margin: "0.35rem 0 0" }}>{m.body}</p>
              </li>
            ))}
          </ul>
        )}
        <form method="post" action={`/api/admin/jobs/${id}/message`}>
          <div className="field">
            <label htmlFor="msg-body">Write</label>
            <textarea id="msg-body" name="body" rows={3} required />
          </div>
          <div className="btn-row">
            <button className="btn btn-secondary" type="submit" name="kind" value="client">
              Ask the client (they are emailed)
            </button>
            <button className="btn btn-secondary" type="submit" name="kind" value="internal">
              Save as internal note
            </button>
          </div>
        </form>
      </Fold>

      {money && (
        <section className="card stack" id="documents">
          {/* A2-14, C14-11: documents linked to this job; a quote added before the proposal stays internal until it is sent. */}
          <h2>Documents</h2>
          <DocumentList
            docs={await listDocuments(job.user_id, { forClient: false, jobId: id })}
            reports={[]}
            viewerId={me.id}
            mode="office"
            back={`/admin/jobs/${id}`}
            jobs={[{ id, name: job.name }]}
            maxMb={maxMb}
            canUnflag
          />
          <DocumentUploader
            forUser={job.user_id}
            jobId={id}
            defaultType="quote"
            hiddenOption
            defaultHidden={["Requested", "Draft"].includes(job.status)}
            label="Attach a PDF quote or document"
            maxMb={maxMb}
          />
          <DocumentLinkForm forUser={job.user_id} jobId={id} back={`/admin/jobs/${id}`} />
          {["Completed", "Paid"].includes(job.status) && <p><Link href={`/jobs/${id}/report`}>Open the job report</Link></p>}
        </section>
      )}


      {full.lines.length > 0 && (
        <section className="card">
          <h2>{job.status === "Proposed" ? "What the client sees" : "Agreed lines"}</h2>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Line</th>
                  <th scope="col" className="num">Hours</th>
                  {money && <th scope="col" className="num">Amount</th>}
                </tr>
              </thead>
              <tbody>
                {full.lines.map((l) => (
                  <tr key={l.id}>
                    <td>
                      {l.type_label}
                      {l.description ? <div className="muted">{l.description}</div> : null}
                    </td>
                    <td className="num">{l.mode === "hours" ? l.hours : "fixed"}</td>
                    {money && <td className="num">{eurExact(lineAmount(l))}</td>}
                  </tr>
                ))}
                {job.materials_estimate_eur ? (
                  <tr>
                    <td>Materials <div className="muted">estimated</div></td>
                    <td className="num" />
                    {money && <td className="num">{eurExact(job.materials_estimate_eur)}</td>}
                  </tr>
                ) : null}
              </tbody>
              {money && (
                <tfoot>
                  <tr>
                    <th scope="row">Estimate</th>
                    <td />
                    <td className="num"><strong>{eurExact(full.estimate + (job.materials_estimate_eur ?? 0))}</strong></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          {full.assignees.length > 0 && <p className="muted">Assigned: {full.assignees.map((a) => a.name ?? a.email).join(", ")}</p>}
        </section>
      )}

      {["Completed", "Paid"].includes(job.status) && (
        <section className="card" id="bill">
          <h2>Report and bill</h2>
          <p style={{ whiteSpace: "pre-wrap" }}>{job.report_text ?? <span className="muted">No report.</span>}</p>
          {money && (
            <>
              {mats.length > 0 && (
                <ul>
                  {mats.map((m) => (
                    <li key={m.id}>{m.quantity} × {m.description}: {eurExact(materialPrice(m))}</li>
                  ))}
                </ul>
              )}
              <p>
                {b.paidInAdvance ? (
                  <>
                    Paid in advance {eurExact(b.prepaid)}: that is the price, so <strong>{eurExact(0)} to pay</strong>.{" "}
                    <span className="muted">Work recorded, for your records: labour {eurExact(b.labour)} + materials {eurExact(b.materials)} = {eurExact(b.work)}.</span>
                  </>
                ) : (
                  <>
                    Labour {eurExact(b.labour)} + materials {eurExact(b.materials)} = {eurExact(b.subtotal)}
                    {b.credit ? ` − credit ${eurExact(b.credit)}` : ""} → <strong>{eurExact(b.due)} to pay</strong>
                  </>
                )}
              </p>
            </>
          )}
          {job.status === "Paid" && (
            <p>
              Paid {job.paid_at ? formatDateLong(job.paid_at) : ""} by {job.paid_method}.{" "}
              {job.receipt_media_id && <a href={`/m/${job.receipt_media_id}`}>Receipt PDF</a>}
            </p>
          )}
        </section>
      )}

      <JobCharges jobId={id} office canMoney={money} />

      {job.status === "Confirmed" && (
        <form method="post" action={`/api/admin/jobs/${id}/charges`} className="card">
          <h2>No access on arrival</h2>
          <input type="hidden" name="action" value="no_access" />
          <p className="muted">
            Nobody home and no way in. This cancels the job and charges it as a late cancellation (the client&apos;s free one
            a year applies). You can waive the charge afterwards.
          </p>
          <button className="btn btn-secondary" type="submit">Record no access</button>
        </form>
      )}

      {canCancel && (
        <form method="post" action="/api/admin/jobs/cancel" className="card">
          <h2>Cancel this job</h2>
          <input type="hidden" name="job_id" value={id} />
          <p className="muted">The client is told, and any calendar invitation is withdrawn.</p>
          <button className="btn btn-secondary" type="submit">Cancel the job</button>
        </form>
      )}

      <Fold title="History" count={(eventsRes.results ?? []).length || null}>
        {/* Newest first; reversed keeps the numbers counting from the first event. */}
        <ol reversed>
          {(eventsRes.results ?? []).map((e, i) => (
            <li key={i}>
              {formatDateLong(e.created_at)}: {e.from_status ? `${e.from_status} → ` : ""}
              {e.to_status}
              {e.name ? ` by ${e.name}` : ""}
              {e.note ? <span className="muted"> — {e.note}</span> : null}
            </li>
          ))}
        </ol>
      </Fold>
    </div>
  );
}

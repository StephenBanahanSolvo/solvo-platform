import { dayDateTime } from "@/lib/dates";
import Link from "next/link";
import { lengthText } from "@/lib/format";
import JobName from "@/components/JobName";
import Fold from "@/components/Fold";
import { redirect } from "next/navigation";
import JobCharges from "@/components/JobCharges";
import { stripeReady } from "@/lib/stripe";
import JobMediaGrid from "@/components/JobMediaGrid";
import JobTasks from "@/components/JobTasks";
import Lines from "@/components/JobLines";
import StatusPill from "@/components/StatusPill";
import { jobForPage } from "@/lib/clientjob";
import { creditState } from "@/lib/credit";
import { formatDateLong } from "@/lib/availability";
import { loadJob, effectiveStart } from "@/lib/jobview";
import { markJobRead } from "@/lib/notify";
import { bill, materialPrice, materials } from "@/lib/bill";
import { eurExact } from "@/lib/rates";
import { now } from "@/lib/db";
import { rescheduleRequestsLeft, RESCHEDULE_USED_UP } from "@/lib/reschedule";
import { listDocuments, opensInApp, typeLabel } from "@/lib/documents";
import { listVisits, visitKey, visitWhen, type Visit } from "@/lib/visits";
import { lineAmount } from "@/lib/rates";

export const dynamic = "force-dynamic";
export const metadata = { title: "Job" };

/**
 * C14: the client's window onto one job record. What it shows depends on the
 * status; what it may show is decided by loadJob(forClient) — internal notes
 * and hidden staff media never reach this page.
 */
export default async function JobPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string; preview?: string; open?: string }>;
}) {
  const { id } = await params;
  const { ok, error, preview: pv, open } = await searchParams;
  // A4-15: the office can open the page exactly as the client sees it, read-only.
  const { user, job, preview } = await jobForPage(id, pv === "1");
  if (!preview) await markJobRead(user.id, id);
  if (job.status === "Draft" && !preview) redirect(`/jobs/${id}/edit?step=${job.draft_step}`);
  const full = (await loadJob(id, { forClient: true }))!;
  const start = effectiveStart(job);
  const nowU = now();

  const proposed = job.status === "Proposed";
  const mats = ["Completed", "Paid"].includes(job.status) ? await materials(id) : [];
  const b = bill(full, mats);
  const canPay = job.status === "Completed" && (await stripeReady());
  const docs = await listDocuments(user.id, { forClient: true, jobId: id });
  const confirmed = job.status === "Confirmed";
  // C14-04: the limit itself is never shown to the client.
  const reschedLeft = confirmed ? await rescheduleRequestsLeft(id) : 0;
  const cancellable =
    ["Requested", "Confirmed"].includes(job.status) || (job.status === "Proposed" && !!job.changes_requested_at);
  const released = job.status === "Completed" || job.status === "Paid";
  // X-21: once a job is booked, the request and messages are reference and fold away.
  const booked = !["Requested", "Proposed"].includes(job.status);
  // A2-19: the estimated credit line on a proposal, where the client chose to use credit.
  // C14-19, C14-20: the job's visits, and any more visits waiting for an answer.
  const visits = await listVisits(job);
  const agreedVisits = visits.filter((v) => v.status === "booked");
  const askVisits = ["Confirmed", "In progress"].includes(job.status) && job.visits_proposed_at ? visits.filter((v) => v.status === "proposed") : [];
  const nextVisit = agreedVisits.find((v) => v.start + v.duration_min * 60 > nowU);
  // A2-24: proposed moves of agreed visits, and the visits added.
  const askNew = askVisits.filter((v) => !v.replaces);
  const askMoves = askVisits
    .filter((v) => v.replaces)
    .map((m) => ({ move: m, n: agreedVisits.findIndex((a) => visitKey(a) === m.replaces) + 1, old: agreedVisits.find((a) => visitKey(a) === m.replaces) }))
    .filter((x) => x.old);
  // C14-04: the visits a client can ask to move.
  const movable = agreedVisits.filter((v) => v.start > nowU);
  const credit = proposed && job.use_credit && user.is_member ? (await creditState(user.id)).available : null;

  const body = (
    <div className="stack">
      <div>
        <Link className="backlink" href={["Paid", "Cancelled"].includes(job.status) ? "/jobs/history" : "/jobs"}>
          <span aria-hidden="true">&larr;</span> {["Paid", "Cancelled"].includes(job.status) ? "Back to work history" : "Back to upcoming work"}
        </Link>
        <h1><JobName name={job.name} /></h1>
        <div className="btn-row">
          <StatusPill status={job.status} client />
          {job.is_emergency ? <span className="pill pill-cancelled">Emergency</span> : null}
        </div>
      </div>
      {ok && <div className="msg msg-ok" role="status">{ok}</div>}
      {error && <div className="msg msg-error" role="alert">{error}</div>}

      {/* C14-17: next step first. */}
      {job.status === "Requested" && (
        <div className="card next-step" role="status">
          <h2>What happens next</h2>
          <p>Solvo is preparing your proposal: a time and an estimate. We will let you know when it is ready.</p>
        </div>
      )}

      {proposed && (
        <section className="card" style={{ borderColor: "var(--plan-soon)" }} aria-labelledby="proposal">
          <h2 id="proposal">Solvo&apos;s proposal — needs your approval</h2>
          <dl className="kv">
            {/* X-27: a company's proposal is in its name, with the contact person and NIF. */}
            {full.client.is_company ? (
              <>
                <dt>For</dt>
                <dd>
                  {full.client.name}
                  {full.client.contact_name ? `, contact ${full.client.contact_name}` : ""}
                  {full.client.nif ? <>, NIF <span className="mono">{full.client.nif}</span></> : null}
                </dd>
              </>
            ) : null}
            {visits.length > 1 ? (
              <>
                <dt>Visits</dt>
                <dd><VisitList visits={visits} /></dd>
              </>
            ) : (
              <>
                <dt>When</dt>
                <dd>{start ? formatDateLong(start) : "—"}</dd>
                <dt>Expected</dt>
                <dd>about {lengthText(job.duration_min)}</dd>
              </>
            )}
            {job.response_deadline && (
              <>
                <dt>Answer by</dt>
                <dd>
                  <strong>{formatDateLong(job.response_deadline)}</strong>. After that the time is released.
                </dd>
              </>
            )}
          </dl>
          {job.proposal_note && (
            <>
              <h3>Note from Solvo</h3>
              <p style={{ whiteSpace: "pre-wrap" }}>{job.proposal_note}</p>
            </>
          )}
          <Lines full={full} credit={credit} />
          {job.changes_requested_at ? (
            <p className="msg msg-info">You asked for changes. Solvo will send a revised proposal.</p>
          ) : null}
          {job.response_deadline && job.response_deadline > nowU && (
            <>
              <p className="hint">
                By approving you accept our{" "}
                <a href="/terms" target="_blank" rel="noopener noreferrer">terms and conditions</a>.
              </p>
              <form method="post" action={`/api/jobs/${id}/respond`} className="btn-row">
                <button className="btn btn-primary" type="submit" name="answer" value="accept">
                  Approve
                </button>
                <button className="btn btn-danger" type="submit" name="answer" value="decline">
                  Decline
                </button>
              </form>
              <details className="request-changes">
                <summary className="btn btn-secondary">Request changes</summary>
                <form method="post" action={`/api/jobs/${id}/respond`}>
                  <div className="field">
                    <label htmlFor="changes">What would you like changed?</label>
                    <p className="hint">A different time, or a question about the estimate. Solvo will reply with a revised proposal.</p>
                    <textarea id="changes" name="note" rows={3} required />
                  </div>
                  <button className="btn btn-secondary" type="submit" name="answer" value="changes">
                    Send
                  </button>
                </form>
              </details>
            </>
          )}
        </section>
      )}

      {askVisits.length > 0 && (
        <section className="card stack" style={{ borderColor: "var(--plan-soon)" }} aria-labelledby="more-visits-h" id="more-visits">
          <h2 id="more-visits-h">
            {askMoves.length && askNew.length ? "Visit changes" : askMoves.length ? "New visit times" : "More visits"} — needs your approval
          </h2>
          {askMoves.length > 0 && (
            <>
              <p>
                Solvo proposes {askMoves.length === 1 ? "a new time for one of your visits" : `new times for ${askMoves.length} of your visits`}. Until
                you answer, your visits stay at the times already agreed.
              </p>
              <ul className="visit-list">
                {askMoves.map(({ move, n, old }) => (
                  <li key={move.id ?? n}>
                    <strong>Visit {n}</strong>
                    <span>
                      <s className="muted">{visitWhen(old!)}</s> → {visitWhen(move)}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {askNew.length > 0 && (
            <>
              <p>
                To finish the work, Solvo proposes {askNew.length === 1 ? "another visit" : `${askNew.length} more visits`}. The
                visits already agreed stay booked whatever you decide.
              </p>
              <VisitList visits={askNew} startNumber={agreedVisits.length + 1} total={agreedVisits.length + askNew.length} />
            </>
          )}
          {job.visits_note && (
            <>
              <h3>Note from Solvo</h3>
              <p style={{ whiteSpace: "pre-wrap" }}>{job.visits_note}</p>
            </>
          )}
          {full.pendingLines.length > 0 && (
            <>
              <h3>Extra work</h3>
              <ul className="visit-list">
                {full.pendingLines.map((l) => (
                  <li key={l.id}>
                    <span>{l.type_label}{l.description ? `: ${l.description}` : ""}</span>
                    <span className="muted">
                      {l.mode === "hours" ? `estimate ${l.hours} h, billed on actual time` : "fixed price"} · {eurExact(lineAmount(l))}
                    </span>
                  </li>
                ))}
              </ul>
              <p>
                New estimated total: <strong>{eurExact(full.estimate + full.pendingLines.reduce((m, l) => m + lineAmount(l), 0))}</strong>{" "}
                <span className="muted">(was {eurExact(full.estimate)}). Still one call-out.</span>
              </p>
            </>
          )}
          {job.visits_deadline && (
            <p>
              Please answer by <strong>{formatDateLong(job.visits_deadline)}</strong>. {askNew.length ? "After that the extra times are released." : "After that your visits stay at the times already agreed."}
            </p>
          )}
          {job.visits_changes_at ? (
            <p className="msg msg-info">You asked for changes. Solvo will send new times.</p>
          ) : null}
          {!preview && (
            <>
              <p className="hint">
                By approving you accept our{" "}
                <a href="/terms" target="_blank" rel="noopener noreferrer">terms and conditions</a>.
              </p>
              <form method="post" action={`/api/jobs/${id}/visits`} className="btn-row">
                <button className="btn btn-primary" type="submit" name="answer" value="accept">Approve</button>
                <button className="btn btn-danger" type="submit" name="answer" value="decline">Decline</button>
              </form>
              <details className="request-changes">
                <summary className="btn btn-secondary">Request changes</summary>
                <form method="post" action={`/api/jobs/${id}/visits`}>
                  <div className="field">
                    <label htmlFor="vchanges">What would you like changed?</label>
                    <p className="hint">Different days or times, or a question about the extra work.</p>
                    <textarea id="vchanges" name="note" rows={3} required />
                  </div>
                  <button className="btn btn-secondary" type="submit" name="answer" value="changes">Send</button>
                </form>
              </details>
            </>
          )}
        </section>
      )}

      {confirmed && job.moved_at && job.moved_from_start && start ? (
        <section className="card stack" style={{ borderColor: "var(--plan-soon)" }} aria-labelledby="moved-h">
          <h2 id="moved-h">New time for your visit</h2>
          <p>
            The job before yours is taking longer than planned, so your visit now starts at{" "}
            <strong>{formatDateLong(start)}</strong> instead of {formatDateLong(job.moved_from_start)}. It stays booked at the new
            time unless you cancel.
          </p>
          <div className="btn-row">
            <form method="post" action={`/api/jobs/${id}/moved`}>
              <button className="btn btn-primary" type="submit">Accept the new time</button>
            </form>
            <Link className="btn btn-secondary" href={`/jobs/${id}/cancel`}>Cancel at no charge</Link>
          </div>
        </section>
      ) : null}

      {(confirmed || job.status === "In progress") && (
        <section className="card">
          <h2>
            {job.status === "In progress"
              ? "Work under way"
              : (nextVisit?.start ?? start)
                ? `Booked for ${formatDateLong(nextVisit?.start ?? start!)}`
                : "Booked"}
          </h2>
          {agreedVisits.length > 1 && <VisitList visits={agreedVisits} />}
          <dl className="kv">
            {job.status === "In progress" && (
              <>
                <dt>Started</dt>
                <dd>{start ? formatDateLong(start) : "—"}</dd>
              </>
            )}
            {agreedVisits.length <= 1 && (
              <>
                <dt>Expected</dt>
                <dd>about {lengthText(job.duration_min)}</dd>
              </>
            )}
            {full.assignees.length > 0 && (
              <>
                <dt>Who is coming</dt>
                <dd>{full.assignees.map((a) => a.name ?? "A Solvo technician").join(", ")}</dd>
              </>
            )}
          </dl>
          <Lines full={full} />
          {confirmed && reschedLeft <= 0 && (
            <p className="hint" style={{ marginTop: "1rem" }}>{RESCHEDULE_USED_UP}</p>
          )}
          {confirmed && reschedLeft > 0 && (
            <details className="disclosure" style={{ marginTop: "1rem" }}>
            <summary className="btn btn-secondary">Change the time…</summary>
            <form method="post" action={`/api/jobs/${id}/message`} style={{ marginTop: "0.75rem" }}>
              <input type="hidden" name="kind" value="reschedule_request" />
              {movable.length > 1 && (
                <div className="field">
                  <label htmlFor="resched-visit">Which visit?</label>
                  <select id="resched-visit" name="visit" defaultValue={visitKey(movable[0])}>
                    {movable.map((v) => (
                      <option key={visitKey(v)} value={visitKey(v)}>
                        Visit {agreedVisits.indexOf(v) + 1}: {dayDateTime(v.start, false)}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {movable.length === 1 && <input type="hidden" name="visit" value={visitKey(movable[0])} />}
              <div className="field">
                <label htmlFor="resched">Request a new time</label>
                <p className="hint">
                  Say what suits you better. Solvo confirms the change with a new proposal.
                  {movable.length > 1
                    ? movable[0].start - nowU < 24 * 3600
                      ? ` Visit ${agreedVisits.indexOf(movable[0]) + 1} is less than a day away, so changing its time counts as a late cancellation (one a year is free).`
                      : ""
                    : start && start - nowU < 24 * 3600
                      ? " This is less than a day before the start, so a change of time counts as a late cancellation (one a year is free)."
                      : ""}
                </p>
                <textarea id="resched" name="body" rows={2} required />
              </div>
              <button className="btn btn-secondary" type="submit">Send request</button>
            </form>
            </details>
          )}
        </section>
      )}

      {job.status === "Under review" && (
        <div className="card next-step" role="status">
          <h2>What happens next</h2>
          <p>The work is finished. Solvo is checking the report and the bill, and will send them to you shortly.</p>
        </div>
      )}

      {released && (
        <>
          {/* C14-16: the total and Pay now first; once paid, a green paid box. */}
          {job.status === "Paid" ? (
            <section className="card invoice-box invoice-paid" aria-labelledby="inv-h">
              <div>
                <h2 id="inv-h">
                  {b.paidInAdvance ? `Paid in advance ${eurExact(b.prepaid)}` : b.due > 0 ? `Paid ${eurExact(b.due)}` : "Nothing to pay"}
                  {job.paid_at ? ` on ${formatDateLong(job.paid_at)}` : ""}
                </h2>
                <p className="muted">{job.paid_method && job.paid_method !== "Nothing to pay" ? `By ${job.paid_method}. ` : ""}This job is complete.</p>
              </div>
              {job.receipt_media_id ? (
                <a className="btn btn-secondary" href={`/m/${job.receipt_media_id}`}>Receipt (PDF)</a>
              ) : b.due > 0 ? (
                <p className="muted">The receipt will be added here and to your Documents.</p>
              ) : null}
            </section>
          ) : (
            <section className="card invoice-box" aria-labelledby="inv-h" id="pay">
              <div>
                <p className="muted" style={{ margin: 0 }}>Total to pay</p>
                <h2 id="inv-h" className="invoice-total">{eurExact(b.due)}</h2>
              </div>
              {b.due > 0 && canPay ? (
                <form method="post" action="/api/stripe/checkout" className="invoice-pay">
                  <input type="hidden" name="kind" value="bill" />
                  <input type="hidden" name="job_id" value={id} />
                  <button className="btn btn-primary btn-large" type="submit">Pay now</button>
                  <p className="muted">Card, MB WAY, Apple Pay or Google Pay on Stripe&apos;s secure page. Bank transfer or cash also work (IBAN and reference available upon request).</p>
                </form>
              ) : (
                <p className="muted">Pay Solvo by bank transfer or cash (IBAN and reference available upon request).</p>
              )}
            </section>
          )}

          <Fold title="Breakdown" open className="breakdown">
            <Lines full={full} actual />
            {mats.length > 0 && (
              <>
                <h3>Materials</h3>
                <ul>
                  {mats.map((m) => (
                    <li key={m.id}>
                      {m.quantity} × {m.description}: {eurExact(materialPrice(m))}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {b.paidInAdvance ? null : (b.materials || b.credit) ? (
            <dl className="kv">
              <dt>Work</dt>
              <dd>{eurExact(b.labour)}</dd>
              {b.materials ? (
                <>
                  <dt>Materials</dt>
                  <dd>{eurExact(b.materials)}</dd>
                </>
              ) : null}
              {b.credit ? (
                <>
                  <dt>Solvo Plus credit used</dt>
                  <dd>−{eurExact(b.credit)}</dd>
                </>
              ) : null}
              <dt>Total</dt>
              <dd><strong>{eurExact(b.due)}</strong></dd>
            </dl>
            ) : null}
          </Fold>

          <section className="card">
            <h2>Report</h2>
            {job.report_text ? <p style={{ whiteSpace: "pre-wrap" }}>{job.report_text}</p> : <p className="muted">No written report.</p>}
            <h3>Photos</h3>
            <JobMediaGrid media={full.media.filter((m) => m.tag)} empty="No before and after photos." />
            <div className="btn-row" style={{ marginTop: "1rem" }}>
              <Link className="btn btn-secondary" href={`/jobs/${id}/report`}>Open the job report</Link>
              <form method="post" action={`/api/jobs/${id}/rebook`}>
                <button className="btn btn-secondary" type="submit">Rebook this job</button>
              </form>
            </div>
          </section>
        </>
      )}

      {docs.length > 0 && (
        <section className="card" id="documents">
          {/* C14-11: documents linked to this job, for example the PDF quote. */}
          <h2>Documents</h2>
          <ul>
            {docs.map((d) => (
              <li key={d.id}>
                {typeLabel(d.type)}:{" "}
                {d.url ? (
                  <a href={d.url} target="_blank" rel="noopener noreferrer">{d.title} <span aria-hidden="true">↗</span></a>
                ) : d.media_id ? (
                  <a href={`/m/${d.media_id}`} {...(d.mime && opensInApp(d.mime) ? { target: "_blank", rel: "noreferrer" } : {})}>{d.title}</a>
                ) : (
                  d.title
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {job.status === "Cancelled" && (
        <section className="card">
          {/* J-07: every cancellation shows its reason. */}
          <p className="muted">
            Cancelled{job.cancelled_at ? ` on ${formatDateLong(job.cancelled_at)}` : ""}
            {job.cancel_reason ? ` — ${job.cancel_reason.toLowerCase()}` : ""}.
          </p>
          <form method="post" action={`/api/jobs/${id}/rebook`}>
            <button className="btn btn-secondary" type="submit">Rebook this job</button>
          </form>
        </section>
      )}

      <JobCharges jobId={id} canPay={await stripeReady()} />

      <Fold title="Your request" open={!booked}>
        <dl className="kv">
          <dt>Types</dt>
          <dd>{full.types.map((t) => t.label).join(", ") || "—"}</dd>
          <dt>Property</dt>
          <dd style={{ whiteSpace: "pre-wrap" }}>{full.property ? `${full.property.label}: ${full.property.address_text ?? ""}` : "—"}</dd>
          <dt>Preferred</dt>
          <dd>{job.requested_start ? formatDateLong(job.requested_start) : "—"}</dd>
          <dt>Access</dt>
          <dd style={{ whiteSpace: "pre-wrap" }}>{job.access_override ?? "—"}</dd>
        </dl>
        <p style={{ whiteSpace: "pre-wrap" }}>{job.client_note ?? <span className="muted">No description.</span>}</p>
        <JobMediaGrid media={full.media.filter((m) => m.owner_user_id === job.user_id && !m.task_id)} empty={full.tasks.length ? "No general photos." : "You added no photos."} captionFor={user.id} captionBack={`/jobs/${id}`} />
        {full.tasks.length > 0 && (
          <div style={{ marginTop: "1rem" }}>
            <JobTasks jobId={id} tasks={full.tasks} media={full.media} mode="view" back={`/jobs/${id}`} showStatus={["Completed", "Paid"].includes(job.status)} />
          </div>
        )}
      </Fold>

      <Fold title="Messages" id="messages" count={full.messages.length || null} open={!booked || open === "messages"}>
        {!full.messages.length ? (
          <p className="muted">No messages.</p>
        ) : (
          <ul className="stack" style={{ listStyle: "none", padding: 0 }}>
            {full.messages.map((m) => (
              <li key={m.id} className="msg" style={{ borderColor: "var(--border)" }}>
                <strong>{m.author_name}</strong> <span className="muted">{formatDateLong(m.created_at)}</span>
                <p style={{ whiteSpace: "pre-wrap", margin: "0.35rem 0 0" }}>{m.body}</p>
              </li>
            ))}
          </ul>
        )}
        {!["Cancelled", "Paid"].includes(job.status) && (
          <form method="post" action={`/api/jobs/${id}/message`}>
            <input type="hidden" name="kind" value="note" />
            <div className="field">
              <label htmlFor="note-body">Write to Solvo</label>
              <textarea id="note-body" name="body" rows={3} required />
            </div>
            <button className="btn btn-secondary" type="submit">Send</button>
          </form>
        )}
      </Fold>

      {cancellable && (
        <section className="card">
          <h2>Cancel</h2>
          <p className="muted">You will see whether any charge applies before anything is cancelled.</p>
          <Link className="btn btn-danger" href={`/jobs/${id}/cancel`}>Cancel this job…</Link>
        </section>
      )}

      <p>
        <Link className="btn btn-secondary" href="/dashboard">Back to dashboard</Link>
      </p>
    </div>
  );
  if (!preview) return body;
  return (
    <div className="stack">
      <div className="msg msg-info preview-banner" role="status">
        <strong>Seeing this job as {user.name ?? user.email} sees it.</strong> Read-only: buttons are switched off.{" "}
        <Link href={`/admin/jobs/${id}`}>Back to the job</Link> · <Link href={`/dashboard?as=${user.id}`}>Their dashboard</Link>
      </div>
      <fieldset disabled className="preview-frame">
        {body}
      </fieldset>
    </div>
  );
}

/** C14-19: "Visit 1 of 3: Tuesday 12 January, 09:00 to 13:00", past visits marked done. */
function VisitList({ visits, startNumber = 1, total }: { visits: Visit[]; startNumber?: number; total?: number }) {
  const of = total ?? visits.length;
  return (
    <ul className="visit-list">
      {visits.map((v, i) => (
        <li key={v.id ?? "first"}>
          <strong>Visit {startNumber + i} of {of}</strong>
          <span>{visitWhen(v)}</span>
          {v.done && <span className="pill pill-completed">Done</span>}
        </li>
      ))}
    </ul>
  );
}

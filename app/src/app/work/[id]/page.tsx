import Link from "next/link";
import JobName from "@/components/JobName";
import { redirect } from "next/navigation";
import JobMediaGrid from "@/components/JobMediaGrid";
import JobTasks from "@/components/JobTasks";
import MediaUploader from "@/components/MediaUploader";
import StatusPill from "@/components/StatusPill";
import StaffMediaSelect from "@/components/StaffMediaSelect";
import VoiceRecorder from "@/components/VoiceRecorder";
import { canSeeFinances, canSeeJob, isOffice, requireStaffPage } from "@/lib/authz";
import { formatDateLong, lisbonDate, lisbonTime, lisbonToUnix } from "@/lib/availability";
import { bill, materialPrice, materials } from "@/lib/bill";
import { now, setting } from "@/lib/db";
import { planExtension, visitsFor } from "@/lib/extend";
import { loadJob, effectiveStart } from "@/lib/jobview";
import { markJobRead } from "@/lib/notify";
import { eurExact } from "@/lib/rates";

export const dynamic = "force-dynamic";
export const metadata = { title: "On site" };

/**
 * A6, phone-first, online only (no offline for now — Sam, 2026-10-08):
 * everything for the day — client, access, the request — then start the
 * timer, capture before/during/after media with client visibility, log
 * materials, and complete the job for the office to review. Technicians see
 * no prices (A9-01); office staff with finance access do.
 */
export default async function WorkJobPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string; end?: string; sent?: string; draft?: string }>;
}) {
  const user = await requireStaffPage();
  const { id } = await params;
  const { ok, error, end: endQ, sent: sentQ, draft: draftQ } = await searchParams;
  if (!(await canSeeJob(user, id))) redirect("/work");
  const full = await loadJob(id, { forClient: false });
  if (!full) redirect("/work");
  await markJobRead(user.id, id);
  const { job, client, property } = full;
  const start = effectiveStart(job);
  const money = canSeeFinances(user);
  const mats = await materials(id);
  const b = bill(full, mats);
  const margin = await setting<number>("materials_margin_pct", 15);
  const maxSeconds = await setting<number>("video_max_seconds", 60);
  const elapsed = job.timer_seconds + (job.timer_started_at ? now() - job.timer_started_at : 0);
  const working = job.status === "In progress";
  const hourly = full.lines.filter((l) => l.mode === "hours" && l.type_key !== "callout");
  const staffMedia = full.media.filter((m) => m.owner_user_id !== client.id);
  // System notes carry the proposal's estimate; technicians see no money (A9-01).
  const notes = money ? full.messages : full.messages.filter((m) => m.kind !== "system");
  // A6-13/14: extend, shorten or add a visit while the job is in progress.
  const visits = await visitsFor(id);
  const booked = job.confirmed_start;
  const bookedEnd = booked ? booked + (job.duration_min ?? 60) * 60 : null;
  const wantEnd = booked && endQ && /^\d{2}:\d{2}$/.test(endQ) ? lisbonToUnix(lisbonDate(booked), endQ) : null;
  const plan = working && booked && wantEnd && bookedEnd && wantEnd > bookedEnd ? await planExtension(job, wantEnd) : null;
  const tomorrow = lisbonDate(now() + 86400);
  const sent = sentQ === "1";

  const whereWhenBody = (
    <dl className="kv">
      <dt>When</dt>
      <dd>
        {start ? `${formatDateLong(start)}, about ${job.duration_min ?? 60} minutes` : "Not set"}
        {visits.map((v) => (
          <span key={v.id} style={{ display: "block" }}>Then {formatDateLong(v.start)}, {v.duration_min} minutes</span>
        ))}
      </dd>
      <dt>Client</dt>
      <dd>
        {client.name ?? client.email}
        {client.phone ? (
          <>
            {" · "}
            <a href={`tel:${client.phone.replace(/\s+/g, "")}`}>{client.phone}</a>
          </>
        ) : null}
      </dd>
      <dt>Address</dt>
      <dd style={{ whiteSpace: "pre-wrap" }}>
        {property?.address_text ?? "—"}
        {property?.address_text ? (
          <>
            {" "}
            <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(property.address_text)}`} target="_blank" rel="noreferrer">
              Directions
            </a>
          </>
        ) : null}
      </dd>
      <dt>Access</dt>
      <dd style={{ whiteSpace: "pre-wrap" }}>{job.access_override ?? property?.access_notes ?? "—"}</dd>
      <dt>Client at home</dt>
      <dd>{job.client_home ? "Yes" : "No"}</dd>
    </dl>
  );
  const whereWhen = (
    <section className="card">
      <h2>When and where</h2>
      {whereWhenBody}
    </section>
  );
  const theWork = (
    <section className="card">
      <h2>The work</h2>
      {full.lines.filter((l) => l.type_key !== "callout").length ? (
        <ul>
          {full.lines
            .filter((l) => l.type_key !== "callout")
            .map((l) => (
              <li key={l.id}>
                <strong>{l.type_label}</strong>
                {l.mode === "hours" && l.hours ? ` — about ${l.hours} h` : " — quoted"}
                {l.description ? `: ${l.description}` : ""}
              </li>
            ))}
        </ul>
      ) : null}
      <h3>What the client wrote</h3>
      <p style={{ whiteSpace: "pre-wrap" }}>{job.client_note ?? <span className="muted">Nothing written.</span>}</p>
      <JobMediaGrid media={full.media.filter((m) => m.owner_user_id === client.id && !m.task_id)} empty="The client added no photos." />
      {full.tasks.length > 0 && (
        <JobTasks jobId={id} tasks={full.tasks} media={full.media} mode="view" back={`/work/${id}`} showVisibility showStatus={false} />
      )}
    </section>
  );

  return (
    <div className="stack">
      <div className="btn-row" style={{ justifyContent: "space-between" }}>
        <Link className="backlink" href="/work"><span aria-hidden="true">&larr;</span> Back to Today</Link>
        {/* A6-19: a proper button back to the office side, like "On-site view" there. */}
        {user.staff_role !== "technician" && (
          <Link className="btn btn-secondary" href={`/admin/jobs/${id}`}>Office view</Link>
        )}
      </div>
      <div className="job-head">
        <div>
          <h1><JobName name={job.name} /></h1>
          <div className="btn-row" style={{ marginTop: "0.4rem" }}>
            <StatusPill status={job.status} />
            {job.is_emergency ? <span className="pill pill-cancelled">Emergency</span> : null}
            {job.status === "Proposed" && <span className="muted">Waiting for the client to accept.</span>}
          </div>
        </div>
        {/* A6-16: the timer sits in line with the job name, on the right. */}
        {working && (
          <div className="timer-box" aria-label="Time on this job">
            <div>
              <strong className="mono timer">
                {Math.floor(elapsed / 3600)}h {String(Math.floor((elapsed % 3600) / 60)).padStart(2, "0")}m
              </strong>
              <div className="muted" style={{ fontSize: "0.8rem" }}>{job.timer_started_at ? "running" : "paused"} · reload to update</div>
            </div>
            <form method="post" action={`/api/work/${id}/timer`}>
              <input type="hidden" name="action" value={job.timer_started_at ? "pause" : "resume"} />
              <button className="btn btn-secondary" type="submit">{job.timer_started_at ? "Pause" : "Resume"}</button>
            </form>
          </div>
        )}
      </div>
      {ok && <div className="msg msg-ok" role="status">{ok}</div>}
      {error && <div className="msg msg-error" role="alert">{error}</div>}

      {/* A6-17: after completing, a short confirmation rather than the whole job again. */}
      {job.status === "Under review" && (
        <section className="card stack">
          <h2>{sent ? "Sent for review" : "With the office for review"}</h2>
          <p style={{ margin: 0 }}>The office checks the report and the bill before the client sees them. Nothing more is needed from you.</p>
          <form method="post" action={`/api/work/${id}/note`} className="stack">
            <div className="field">
              <label htmlFor="late-note">Anything else for the office? (optional)</label>
              <textarea id="late-note" name="body" rows={3} maxLength={3000} placeholder="Materials you forgot to log, extra work done, a task you could not finish and why" />
            </div>
            <div>
              <button className="btn btn-secondary" type="submit">Send to the office</button>
            </div>
          </form>
          <div>
            <Link className="btn btn-primary" href="/work">Back to Today</Link>
          </div>
        </section>
      )}

      {/* Before the job starts: where, when and what (A6-02). */}
      {!working && job.status !== "Under review" && whereWhen}
      {!working && job.status !== "Under review" && theWork}

      {job.status === "Confirmed" && (
        <form method="post" action={`/api/work/${id}/timer`} className="card">
          <input type="hidden" name="action" value="start" />
          <p>Start the job once you are on site. The timer runs until you complete it; you can pause it.</p>
          <button className="btn btn-primary" type="submit">Start job</button>
        </form>
      )}

      {/* A6-16: once started, the tasks come first, each with its own photos and voice notes. */}
      {working && full.tasks.length > 0 && (
        <div className="card">
          <JobTasks
            jobId={id}
            tasks={full.tasks}
            media={full.media}
            mode="site"
            back={`/work/${id}`}
            propertyId={property?.id}
            maxSeconds={maxSeconds}
            showVisibility
            showStatus
            staffEdit
          />
        </div>
      )}
      {working && !full.tasks.length && (
        <section className="card stack" id="tasks" aria-labelledby="job-item-h">
          <h2 id="job-item-h">The job</h2>
          <p style={{ whiteSpace: "pre-wrap", margin: 0 }}>{job.client_note ?? <span className="muted">The client wrote no description.</span>}</p>
          <JobMediaGrid media={full.media.filter((m) => !m.task_id)} showVisibility empty="No photos yet." />
          {property && (
            <div className="grid task-capture">
              <MediaUploader propertyId={property.id} jobId={id} maxSeconds={maxSeconds} staffOptions label="Photos and video" />
              <VoiceRecorder jobId={id} />
            </div>
          )}
        </section>
      )}
      {/* A6-20: split a job sent without tasks into tasks, on site. */}
      {working && !full.tasks.length && (
        <JobTasks jobId={id} tasks={[]} media={full.media} mode="site" back={`/work/${id}`} propertyId={property?.id} staffEdit />
      )}

      {working && booked && bookedEnd && (
        <details className="card stack collapse-card" id="extend" open={!!endQ}>
          <summary>Change the time or add a visit</summary>
          <p className="muted">
            Agreed with the client on site, so they are not sent anything. Booked today {lisbonTime(booked)}–{lisbonTime(bookedEnd)}.
          </p>
          <form method="get" action={`/work/${id}#extend`} className="inline-fields">
            <div className="field">
              <label htmlFor="end">New end time today</label>
              <input id="end" name="end" type="time" step={900} defaultValue={endQ ?? lisbonTime(bookedEnd)} required />
            </div>
            <button className="btn btn-secondary" type="submit">Check</button>
          </form>
          {wantEnd && wantEnd !== bookedEnd && (
            <form method="post" action={`/api/work/${id}/extend`} className="stack" style={{ gap: "0.5rem" }}>
              <input type="hidden" name="action" value="end_today" />
              <input type="hidden" name="end" value={endQ} />
              <input type="hidden" name="moves" value={plan ? plan.moves.map((m) => m.id).join(",") : ""} />
              {plan && plan.moves.length > 0 && (
                <div className="msg msg-error" role="status">
                  <p style={{ margin: 0 }}>This runs into {plan.moves.length === 1 ? "a booking" : `${plan.moves.length} bookings`}. Saving moves {plan.moves.length === 1 ? "it" : "them"} and tells {plan.moves.length === 1 ? "that client" : "those clients"}, who can accept or cancel at no charge:</p>
                  <ul style={{ margin: "0.5rem 0 0" }}>
                    {plan.moves.map((m) => (
                      <li key={m.id}><span className="mono">{m.name}</span>{m.client_name ? ` (${m.client_name})` : ""}: {lisbonTime(m.from)} → {lisbonTime(m.to)}</li>
                    ))}
                  </ul>
                </div>
              )}
              {plan && plan.clashes.length > 0 && (
                <p className="msg msg-info">
                  Also in the way, not moved (the office is told): {plan.clashes.map((c) => `${c.name} (${c.status}, ${lisbonTime(c.start)})`).join("; ")}.
                </p>
              )}
              {plan && !plan.moves.length && !plan.clashes.length && <p className="muted">Nothing else is booked in that time.</p>}
              <div>
                <button className="btn btn-primary" type="submit">
                  {wantEnd < bookedEnd ? `Shorten to ${endQ}` : `Extend to ${endQ}${plan?.moves.length ? ` and move ${plan.moves.length}` : ""}`}
                </button>
              </div>
            </form>
          )}

          <h3>Another visit</h3>
          {visits.length ? (
            <ul>
              {visits.map((v) => (
                <li key={v.id}>
                  {formatDateLong(v.start)}, {v.duration_min} minutes
                  {v.start > now() && (
                    <form method="post" action={`/api/work/${id}/extend`} style={{ display: "inline", marginLeft: 8 }}>
                      <input type="hidden" name="action" value="remove_visit" />
                      <input type="hidden" name="visit_id" value={v.id} />
                      <button className="btn btn-secondary" type="submit">Remove</button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          ) : null}
          <p className="hint muted">Same job: one call-out and one bill. Pause the timer when you leave and resume it when you are back.</p>
          <form method="post" action={`/api/work/${id}/extend`} className="inline-fields">
            <input type="hidden" name="action" value="visit" />
            <div className="field">
              <label htmlFor="v-date">Day</label>
              <input id="v-date" name="date" type="date" defaultValue={tomorrow} required />
            </div>
            <div className="field">
              <label htmlFor="v-time">Start</label>
              <input id="v-time" name="time" type="time" step={900} defaultValue="09:00" required />
            </div>
            <div className="field">
              <label htmlFor="v-min">Minutes</label>
              <input id="v-min" name="minutes" type="number" min={15} max={720} step={15} defaultValue={60} style={{ width: "6rem" }} required />
            </div>
            <button className="btn btn-secondary" type="submit">Add visit</button>
          </form>
        </details>
      )}

      {working && (
        <section className="card stack" id="materials">
          <h2>Materials</h2>
          {mats.length ? (
            <ul>
              {mats.map((m) => (
                <li key={m.id}>
                  {m.quantity} × {m.description}
                  {money ? ` — cost ${eurExact(m.quantity * m.unit_cost_eur)}, +${m.margin_pct}% = ${eurExact(materialPrice(m))}` : ""}
                  {m.receipt_media_id ? (
                    <>
                      {" "}
                      · <a href={`/m/${m.receipt_media_id}`}>receipt</a>
                    </>
                  ) : null}
                  <form method="post" action={`/api/work/${id}/materials`} style={{ display: "inline", marginLeft: 8 }}>
                    <input type="hidden" name="action" value="remove" />
                    <input type="hidden" name="material_id" value={m.id} />
                    <button className="btn btn-secondary" type="submit">Remove</button>
                  </form>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">None logged. Materials are optional.</p>
          )}
          <form method="post" action={`/api/work/${id}/materials`} encType="multipart/form-data">
            <div className="inline-fields">
              <div className="field" style={{ flex: "2 1 12rem" }}>
                <label htmlFor="m-desc">What</label>
                <input id="m-desc" name="description" type="text" required />
              </div>
              <div className="field">
                <label htmlFor="m-qty">Quantity</label>
                <input id="m-qty" name="quantity" type="number" min="0.01" step="0.01" defaultValue={1} style={{ width: "6rem" }} />
              </div>
              <div className="field">
                <label htmlFor="m-cost">Unit cost (euros)</label>
                <input id="m-cost" name="unit_cost" type="number" min="0" step="0.01" required style={{ width: "7rem" }} />
              </div>
              <div className="field">
                <label htmlFor="m-margin">Margin %</label>
                <input id="m-margin" name="margin" type="number" min="0" step="0.5" defaultValue={margin} style={{ width: "6rem" }} />
              </div>
            </div>
            <div className="field">
              <label htmlFor="m-receipt">Receipt photo (optional, not shown to the client)</label>
              <input id="m-receipt" name="receipt" type="file" accept="image/*,application/pdf" />
            </div>
            <p className="hint muted">Enter every cost the same way — always including IVA — so client prices stay right.</p>
            <button className="btn btn-secondary" type="submit">Add material</button>
          </form>
        </section>
      )}

      {working && (
        <form method="post" action={`/api/work/${id}/complete`} className="card" id="complete">
          <h2>Complete the job</h2>
          {full.tasks.some((t) => t.status === "open") && (
            <div className="msg msg-error" role="alert">
              Still to tick off (A6-15): {full.tasks.filter((t) => t.status === "open").map((t) => t.name).join(", ")}. Mark each done or not
              done <a href="#tasks">above</a> so the client sees what was done.
            </div>
          )}
          <div className="field">
            <label htmlFor="minutes">Total time spent (minutes)</label>
            <p className="hint">From the timer; correct it if needed.</p>
            <input id="minutes" name="minutes" type="number" min="0" step="1" defaultValue={Math.round(elapsed / 60)} style={{ width: "8rem" }} required />
          </div>
          {hourly.length > 1 && (
            <p className="hint muted">The time is shared across the job&apos;s lines in the same proportions as the estimate; the office can adjust it.</p>
          )}
          <div className="field">
            <label htmlFor="report">Report for the client (recommended)</label>
            <p className="hint">What you found and what you did, in a few lines. The photos on the tasks go with it. Save a draft as you go: text not saved is lost if you leave or reload the page.</p>
            <textarea id="report" name="report" rows={4} defaultValue={job.report_draft ?? job.report_text ?? ""} />
          </div>
          <div className="field">
            <label htmlFor="office_note">Notes for the office (optional, not shown to the client)</label>
            <p className="hint">Materials you forgot to log, extra work done in the time, or why a task could not be finished.</p>
            <textarea id="office_note" name="office_note" rows={3} maxLength={3000} defaultValue={job.office_note_draft ?? ""} />
          </div>
          {money && (
            <p className="muted">
              Bill so far: labour {eurExact(b.labour)} + materials {eurExact(b.materials)} = {eurExact(b.work)}{b.paidInAdvance ? ` (paid in advance: ${eurExact(b.prepaid)}, nothing more to pay)` : ""}
              {job.use_credit ? "; the client asked to use credit, applied when the office releases it." : "."}
            </p>
          )}
          {/* A6-22: save the report and office notes without completing, to add to through the day or across visits. */}
          {job.draft_saved_at ? (
            <p className={draftQ === "1" ? "msg msg-ok" : "muted"} role={draftQ === "1" ? "status" : undefined}>
              Draft saved, not sent to anyone: {lisbonDate(job.draft_saved_at) === lisbonDate(now()) ? `today at ${lisbonTime(job.draft_saved_at)}` : formatDateLong(job.draft_saved_at)}.
            </p>
          ) : null}
          <div className="btn-row">
            <button className="btn btn-secondary" type="submit" formAction={`/api/work/${id}/draft`} formNoValidate>Save draft</button>
            <button className="btn btn-primary" type="submit">Complete and send for review</button>
          </div>
        </form>
      )}

      {notes.length > 0 && job.status !== "Under review" && (
        <section className="card">
          <h2>Notes</h2>
          <ul>
            {notes.map((m) => (
              <li key={m.id}>
                <strong>{m.author_name}</strong>
                {m.visibility === "internal" ? " (internal)" : ""}: <span style={{ whiteSpace: "pre-wrap" }}>{m.body}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {/* Retag, hide or flag photos already taken, several at once (A6-05). */}
      {working && staffMedia.length > 0 && (
        <details className="card collapse-card" id="media">
          <summary>Change tags, tasks or visibility, or delete photos already taken</summary>
          <StaffMediaSelect jobId={id} media={staffMedia} canUnflag={isOffice(user)} tasks={full.tasks} />
        </details>
      )}

      {/* A6-16: once started, where and when wait at the bottom, one tap away. */}
      {working && (
        <details className="card collapse-card">
          <summary>Where and when</summary>
          {whereWhenBody}
        </details>
      )}
    </div>
  );
}

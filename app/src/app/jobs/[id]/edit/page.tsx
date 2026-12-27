import Link from "next/link";
import JobName from "@/components/JobName";
import { redirect } from "next/navigation";
import AutosaveForm from "@/components/AutosaveForm";
import DocumentList from "@/components/DocumentList";
import DocumentUploader from "@/components/DocumentUploader";
import JobMediaGrid from "@/components/JobMediaGrid";
import JobTasks from "@/components/JobTasks";
import MediaUploader from "@/components/MediaUploader";
import SlotPicker from "@/components/SlotPicker";
import VoiceRecorder from "@/components/VoiceRecorder";
import { requireOwnJob, stepName } from "@/lib/clientjob";
import { db, setting } from "@/lib/db";
import { documentMaxBytes, listDocuments } from "@/lib/documents";
import { getService } from "@/lib/services";
import { jobTypes } from "@/lib/jobtypes";
import { loadJob } from "@/lib/jobview";
import { creditState } from "@/lib/credit";
import { eurExact } from "@/lib/rates";

export const dynamic = "force-dynamic";
export const metadata = { title: "Schedule work" };

/** C15 Basics, C16 Details, C17 Schedule — one page, one draft, three steps. */
export default async function EditJobPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ step?: string; error?: string; ok?: string }>;
}) {
  const { id } = await params;
  const { step: stepQ, error, ok } = await searchParams;
  const { user, job } = await requireOwnJob(id);
  if (job.status !== "Draft") redirect(`/jobs/${id}`);

  const step = Math.min(3, Math.max(1, Number(stepQ) || job.draft_step || 1));
  const full = (await loadJob(id, { forClient: true }))!;
  const d = await db();
  const action = `/api/jobs/${id}/save`;
  // C22-06/07: a request started from a service.
  const service = job.service_id ? await getService(job.service_id) : null;

  const Steps = (
    <ol className="steps" aria-label="Progress">
      {[1, 2, 3].map((s) => (
        <li key={s} aria-current={s === step ? "step" : undefined} className={s < step ? "done" : undefined}>
          {s}. {stepName(s)}
        </li>
      ))}
    </ol>
  );

  // `form` lets the buttons sit below sections that have forms of their own (step 2).
  const footer = (form?: string) => (
    <div className="btn-row" style={{ marginTop: "1.25rem" }}>
      {step > 1 && (
        <button className="btn btn-secondary" type="submit" name="action" value="back" form={form}>
          Back
        </button>
      )}
      {step < 3 ? (
        <button className="btn btn-primary" type="submit" name="action" value="next" form={form}>
          Next: {stepName(step + 1)}
        </button>
      ) : (
        <button className="btn btn-primary" type="submit" name="action" value="submit" form={form}>
          Send request
        </button>
      )}
      <button className="btn btn-secondary" type="submit" name="action" value="exit" form={form}>
        Save and exit
      </button>
      <Link className="btn btn-secondary" href={`/jobs/${id}/delete`}>
        Delete draft
      </Link>
    </div>
  );
  const Footer = footer();

  // ---------------------------------------------------------------- step 1
  if (step === 1) {
    const types = await jobTypes();
    const chosen = new Set(full.types.map((t) => t.key));
    const { results: props } = await d
      .prepare("SELECT id, label, address_text FROM properties WHERE user_id = ? ORDER BY created_at")
      .bind(user.id)
      .all<{ id: string; label: string; address_text: string | null }>();
    const firstChosen = types.find((t) => chosen.has(t.key));
    return (
      <div className="stack">
        <div>
          <p className="muted" style={{ marginBottom: 0 }}>Schedule work</p>
          <h1>
            <JobName name={`${job.name.split(" ")[0]}${service ? ` ${service.title}` : firstChosen ? ` ${firstChosen.label}` : ""}`} />
          </h1>
          <p className="muted">The reference is set for you; the name follows the first kind of work you pick.</p>
        </div>
        {Steps}
        {error && <div className="msg msg-error" role="alert">{error}</div>}
        <AutosaveForm action={action} className="card">
          <input type="hidden" name="step" value="1" />
          {service ? (
            <fieldset>
              <legend>What kind of work is it?</legend>
              <p>
                <span className="pill pill-requested">Service</span> <strong>{service.title}</strong>
              </p>
              <p className="hint muted">
                You are requesting this service. Something else as well? Send this request first, then start a new job
                for the other work.
              </p>
            </fieldset>
          ) : (
          <fieldset>
            <legend>What kind of work is it?</legend>
            <p className="hint muted">Pick everything that applies. Each becomes its own line on the proposal.</p>
            <div className="choice-grid">
              {types.map((t) => (
                <label key={t.key} className="checkbox">
                  <input type="checkbox" name="types" value={t.key} defaultChecked={chosen.has(t.key)} />
                  <span>{t.label}</span>
                </label>
              ))}
            </div>
            {types.some((t) => t.key === "assessment") && (
              <p className="hint muted">
                Not sure what is needed? Choose <strong>Assessment</strong>: Solvo may visit to look first, then
                quote.
              </p>
            )}
          </fieldset>
          )}

          <fieldset>
            <legend>Which property?</legend>
            {(props ?? []).map((p) => (
              <label key={p.id} className="checkbox">
                <input
                  type="radio"
                  name="property_id"
                  value={p.id}
                  defaultChecked={job.property_id === p.id || (!job.property_id && p === props![0])}
                />
                <span>
                  <strong>{p.label}</strong>
                  {p.address_text ? ` — ${p.address_text}` : " — no address yet"}
                </span>
              </label>
            ))}
            <details>
              <summary style={{ cursor: "pointer", minHeight: 44, display: "flex", alignItems: "center" }}>
                + Add a property
              </summary>
              <label className="checkbox" style={{ marginTop: "0.5rem" }}>
                <input type="radio" name="property_id" value="new" />
                <span>Use this new property for the job</span>
              </label>
              <div className="field">
                <label htmlFor="new_label">Name it</label>
                <input id="new_label" name="new_label" type="text" placeholder="e.g. Beach flat" />
              </div>
              <div className="field">
                <label htmlFor="new_address">Address</label>
                <textarea id="new_address" name="new_address" rows={2} />
              </div>
              <div className="field">
                <label htmlFor="new_access">Access notes</label>
                <textarea id="new_access" name="new_access" rows={2} />
              </div>
            </details>
          </fieldset>
          {Footer}
        </AutosaveForm>
      </div>
    );
  }

  // ---------------------------------------------------------------- step 2
  if (step === 2) {
    const maxSeconds = await setting<number>("video_max_seconds", 60);
    const asks = service?.upload_prompt ? service : null;
    const files = asks ? await listDocuments(user.id, { forClient: true, jobId: id }) : [];
    const maxMb = asks ? Math.round((await documentMaxBytes()) / 1024 / 1024) : 0;
    return (
      <div className="stack">
        <div>
          <h1><JobName name={job.name} /></h1>
        </div>
        {Steps}
        {error && <div className="msg msg-error" role="alert">{error}</div>}
        {ok && <div className="msg msg-ok" role="status">{ok}</div>}
        {asks && (
          <section className="card stack" id="documents">
            <h2>{asks.upload_required ? "Files we need" : "Files"}</h2>
            <p>{asks.upload_prompt}</p>
            {asks.upload_required ? (
              <p className="hint muted">At least one file is needed before you can continue.</p>
            ) : null}
            {files.length ? (
              <DocumentList docs={files} reports={[]} viewerId={user.id} mode="client" back={`/jobs/${id}/edit`} maxMb={maxMb} />
            ) : null}
            <DocumentUploader
              jobId={id}
              defaultType={asks.upload_type}
              fixedType
              accept="application/pdf,.pdf,image/*"
              acceptText="PDF or photo"
              label={files.length ? "Add another file" : "Add a file"}
              maxMb={maxMb}
            />
            <p className="muted">Each file is also saved to your Documents.</p>
          </section>
        )}
        <AutosaveForm action={action} className="card" id="details">
          <input type="hidden" name="step" value="2" />
          <div className="field">
            <label htmlFor="client_note">Describe the job</label>
            <p className="hint">
              What needs doing, and anything you already know about it. A few sentences is plenty — or record a
              voice note below instead.
            </p>
            <textarea id="client_note" name="client_note" rows={6} defaultValue={job.client_note ?? ""} />
          </div>
        </AutosaveForm>

        <section className="stack">
          <h2>Photos, video and voice notes</h2>
          {job.property_id ? (
            <>
              <JobMediaGrid media={full.media.filter((m) => !m.task_id)} empty="Nothing added yet. A photo or two helps us arrive ready." />
              <div className="grid">
                <MediaUploader
                  propertyId={job.property_id}
                  jobId={id}
                  maxSeconds={maxSeconds}
                  label={`Add a photo or video (videos up to ${maxSeconds} seconds)`}
                />
                <VoiceRecorder jobId={id} />
              </div>
              <p className="muted">
                Files upload as soon as you pick them. You can leave this page to use your phone&apos;s camera and
                come back — nothing is lost.
              </p>
            </>
          ) : (
            <div className="msg msg-info">
              Choose the property in <Link href={`/jobs/${id}/edit?step=1`}>step 1</Link> first, then you can add
              photos.
            </div>
          )}
        </section>

        <JobTasks jobId={id} tasks={full.tasks} media={full.media} mode="edit" back={`/jobs/${id}/edit?step=2`} propertyId={job.property_id} maxSeconds={maxSeconds} />

        <div className="card">{footer("details")}</div>
      </div>
    );
  }

  // ---------------------------------------------------------------- step 3
  const property = full.property;
  const credit = user.is_member ? await creditState(user.id) : null;
  return (
    <div className="stack">
      <div>
        <h1><JobName name={job.name} /></h1>
      </div>
      {Steps}
      {error && <div className="msg msg-error" role="alert">{error}</div>}
      <AutosaveForm action={action} className="card">
        <input type="hidden" name="step" value="3" />
        {user.is_member ? (
          <div className="checkbox">
            <input id="use_credit" name="use_credit" type="checkbox" value="1" defaultChecked={!!job.use_credit} />
            <label htmlFor="use_credit">
              Use my Solvo Plus credit for this job — {eurExact(credit?.available ?? 0)} available. It is taken off the
              final cost when the job is done.
            </label>
          </div>
        ) : null}
        <SlotPicker selected={job.requested_start} estimate={job.client_estimate_min} />
        <div className="field">
          <label htmlFor="access">Access for this job</label>
          <p className="hint">
            Keys, pets, parking, gate codes. Filled in from {property ? `"${property.label}"` : "your property"}; change it
            for this job if you need to.
          </p>
          <textarea id="access" name="access" rows={3} defaultValue={job.access_override ?? property?.access_notes ?? ""} />
        </div>
        <div className="checkbox">
          <input id="home" name="home" type="checkbox" value="1" defaultChecked={job.client_home !== 0} />
          <label htmlFor="home">I will be at home</label>
        </div>
        <p className="muted">
          You do not need to estimate hours or cost. Solvo adds that when we send you the proposal.
        </p>
        {Footer}
      </AutosaveForm>
    </div>
  );
}

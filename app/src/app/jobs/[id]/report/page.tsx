import Link from "next/link";
import JobName from "@/components/JobName";
import { redirect } from "next/navigation";
import JobLines from "@/components/JobLines";
import PrintButton from "@/components/PrintButton";
import { currentUser } from "@/lib/auth";
import { canSeeFinances } from "@/lib/authz";
import { formatDateLong } from "@/lib/availability";
import { bill, materialPrice, materials } from "@/lib/bill";
import { listDocuments, typeLabel } from "@/lib/documents";
import { loadJob } from "@/lib/jobview";
import { eurExact } from "@/lib/rates";

export const dynamic = "force-dynamic";
export const metadata = { title: "Job report" };

const TAG: Record<string, string> = { before: "Before", during: "During", after: "After" };

/**
 * C14-12: the job report of a released job (Completed or Paid), laid out to
 * print on A4 or be saved as a PDF from the browser. Derived from the job
 * record, so it is never out of date. The client sees their own; the office
 * (with finance access) sees any.
 */
export default async function JobReportPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) redirect("/login");
  const { id } = await params;
  const staffView = canSeeFinances(user);
  const full = await loadJob(id, { forClient: !staffView });
  if (!full || (!staffView && full.job.user_id !== user.id)) redirect("/jobs?missing=1");
  const { job, client, property } = full;
  if (!["Completed", "Paid"].includes(job.status)) redirect(staffView ? `/admin/jobs/${id}` : `/jobs/${id}`);
  const [mats, docs] = await Promise.all([materials(id), listDocuments(job.user_id, { forClient: true, jobId: id })]);
  const b = bill(full, mats);
  const minutes = Math.round((job.timer_seconds ?? 0) / 60);
  const photos = full.media.filter((m) => m.kind === "photo" && (m.tag === "before" || m.tag === "after") && m.client_visible);

  return (
    <article className="stack report">
      <div className="btn-row no-print">
        <Link className="backlink" href={staffView ? `/admin/jobs/${id}` : `/jobs/${id}`}><span aria-hidden="true">&larr;</span> Back to the job</Link>
        <PrintButton />
      </div>
      <header>
        <p className="muted" style={{ marginBottom: 0 }}>Solvo Home Services · Job report</p>
        <h1 style={{ marginTop: 0 }}><JobName name={job.name} /></h1>
        <dl className="report-facts">
          <dt>Client</dt>
          <dd>
            {client.name ?? client.email}{client.client_code ? ` (${client.client_code})` : ""}
            {/* X-27: a company shows its contact person beneath, and its NIF. */}
            {client.is_company && client.contact_name ? <><br />Contact: {client.contact_name}</> : null}
          </dd>
          {client.nif && (
            <>
              <dt>NIF</dt>
              <dd className="mono">{client.nif}</dd>
            </>
          )}
          {property && (
            <>
              <dt>Property</dt>
              <dd>{property.label}{property.address_text ? `, ${property.address_text}` : ""}</dd>
            </>
          )}
          {job.confirmed_start && (
            <>
              <dt>Visit</dt>
              <dd>{formatDateLong(job.confirmed_start)}</dd>
            </>
          )}
          {job.finished_at && (
            <>
              <dt>Finished</dt>
              <dd>{formatDateLong(job.finished_at)}</dd>
            </>
          )}
          {minutes > 0 && (
            <>
              <dt>Time on site</dt>
              <dd>{Math.floor(minutes / 60) ? `${Math.floor(minutes / 60)} h ` : ""}{minutes % 60} min</dd>
            </>
          )}
          <dt>Status</dt>
          <dd>{job.status === "Paid" ? "Paid" : "Awaiting payment"}</dd>
        </dl>
      </header>

      <section>
        <h2>Work done</h2>
        {job.report_text ? <p style={{ whiteSpace: "pre-wrap" }}>{job.report_text}</p> : <p className="muted">No written report.</p>}
      </section>

      {full.tasks.length > 0 && (
        <section>
          <h2>Tasks</h2>
          <table>
            <tbody>
              {full.tasks.map((t, i) => (
                <tr key={t.id}>
                  <td>{i + 1}. {t.name}</td>
                  <td>{t.status === "done" ? "Done" : t.status === "not_done" ? `Not done${t.reason ? `: ${t.reason}` : ""}` : "Not ticked off"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section>
        <h2>Charges</h2>
        <JobLines full={full} actual />
        {mats.length > 0 && (
          <>
            <h3>Materials</h3>
            <ul>
              {mats.map((m) => (
                <li key={m.id}>{m.quantity} × {m.description}: {eurExact(materialPrice(m))}</li>
              ))}
            </ul>
          </>
        )}
        {b.paidInAdvance ? (
        <p>
          Paid in advance{job.prepaid_method ? ` by ${job.prepaid_method}` : ""}: <strong>{eurExact(b.prepaid)}</strong>. Nothing more to pay.
        </p>
        ) : (
        <p>
          Work {eurExact(b.labour)}
          {b.materials ? ` + materials ${eurExact(b.materials)}` : ""}
          {b.credit ? ` − credit used ${eurExact(b.credit)}` : ""}
          = <strong>{eurExact(b.due)}</strong>
          {job.status === "Paid" ? " (paid)" : " to pay"}
        </p>
        )}
      </section>

      {photos.length > 0 && (
        <section>
          <h2>Before and after</h2>
          <div className="report-photos">
            {photos.map((m) => (
              <figure key={m.id}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/m/${m.id}`} alt={m.caption ?? `${TAG[m.tag!]} photo`} loading="lazy" decoding="async" />
                <figcaption>{TAG[m.tag!]}{m.caption ? `: ${m.caption}` : ""}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      {docs.length > 0 && (
        <section>
          <h2>Documents for this job</h2>
          <ul>
            {docs.map((d) => (
              <li key={d.id}>{typeLabel(d.type)}: {d.title}</li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}

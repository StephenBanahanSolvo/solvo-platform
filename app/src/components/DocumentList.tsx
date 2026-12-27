import Link from "next/link";
import DocumentUploader from "@/components/DocumentUploader";
import { formatDay } from "@/lib/availability";
import { documentVersions, opensInApp, sizeText, typeLabel, UPLOAD_TYPES, type DocRow, type ReportRow } from "@/lib/documents";

/**
 * C10-06..08 and A4-12: a client's documents and derived job reports, one
 * row each. The same list serves the client (their own actions only) and
 * the office (visibility, Important, job link, versions, delete), so the
 * two views cannot drift. Server-rendered; every action is a form post.
 */
export default async function DocumentList({
  docs,
  reports,
  viewerId,
  mode,
  back,
  jobs = [],
  maxMb,
  canUnflag = false,
}: {
  docs: DocRow[];
  reports: ReportRow[];
  viewerId: string;
  mode: "client" | "office";
  back: string;
  /** Office: the client's jobs, for "Linked job". */
  jobs?: { id: string; name: string }[];
  maxMb: number;
  canUnflag?: boolean;
}) {
  const office = mode === "office";
  const versions = new Map(
    await Promise.all(docs.filter((d) => d.versions > 1).map(async (d) => [d.id, await documentVersions(d.id)] as const)),
  );
  const items = [
    ...docs.map((d) => ({ at: d.created_at, doc: d, report: null as ReportRow | null })),
    ...reports.map((r) => ({ at: r.created_at, doc: null as DocRow | null, report: r })),
  ].sort((a, b) => (b.doc?.important ? 1 : 0) - (a.doc?.important ? 1 : 0) || b.at - a.at);
  if (!items.length) return <p className="muted">No documents yet.</p>;

  return (
    <ul className="doc-list">
      {items.map(({ doc, report }) => {
        if (report)
          return (
            <li key={`r-${report.job_id}`} className="doc-item">
              <div className="doc-head">
                <span className="pill pill-completed">Job report</span>
                <Link href={office ? `/admin/jobs/${report.job_id}` : `/jobs/${report.job_id}/report`} className="doc-title">
                  {report.title}
                </Link>
              </div>
              <p className="muted doc-meta">
                {formatDay(report.created_at)} · created automatically when the job was completed ·{" "}
                <Link href={`/jobs/${report.job_id}/report`}>Open the report</Link>
              </p>
            </li>
          );
        const d = doc!;
        const mine = d.added_by === viewerId && !office;
        const canAct = office || mine || (!!d.resource_id && d.user_id === viewerId);
        const canVersion = !d.resource_id && !d.url && (office || mine || (d.type === "floor_plan" && d.user_id === viewerId));
        const href = d.media_id ? `/m/${d.media_id}` : null;
        const inApp = d.mime ? opensInApp(d.mime) : false;
        return (
          <li key={d.id} className="doc-item">
            <div className="doc-head">
              <span className="pill pill-requested">{typeLabel(d.type)}</span>
              {d.url ? (
                <a className="doc-title" href={d.url} target="_blank" rel="noopener noreferrer">
                  {d.title} <span aria-hidden="true">↗</span>
                </a>
              ) : href ? (
                <a className="doc-title" href={href} {...(inApp ? { target: "_blank", rel: "noreferrer" } : {})}>
                  {d.title}
                </a>
              ) : (
                <span className="doc-title">{d.title}</span>
              )}
              {d.important ? <span className="pill pill-cancelled"><span aria-hidden="true">★</span>Important</span> : null}
              {office && !d.client_visible ? <span className="pill pill-cancelled">Hidden from client</span> : null}
            </div>
            {d.caption && <p className="doc-caption">{d.caption}</p>}
            <p className="muted doc-meta">
              {formatDay(d.created_at)}
              {d.resource_id ? " · from the Solvo library" : ` · added by ${d.added_by_staff ? (office ? d.added_by_name ?? "Solvo" : "Solvo") : d.added_by === viewerId ? "you" : d.added_by_name ?? "the client"}`}
              {d.job_name && d.job_id ? (
                <>
                  {" "}· job <Link className="mono" href={office ? `/admin/jobs/${d.job_id}` : `/jobs/${d.job_id}`}>{d.job_name}</Link>
                </>
              ) : null}
              {d.url ? " · web link, opens in a new tab" : ""}
              {d.bytes ? ` · ${sizeText(d.bytes)}` : ""}
              {href && !inApp ? " · downloads" : ""}
              {href && inApp ? (
                <>
                  {" "}· <a href={`${href}?download=1`}>Download</a>
                </>
              ) : null}
            </p>
            {versions.get(d.id) && (
              <details>
                <summary>{d.versions} versions</summary>
                <ul>
                  {versions.get(d.id)!.map((v) => (
                    <li key={v.media_id}>
                      <a href={`/m/${v.media_id}`}>Version {v.version}</a> · {formatDay(v.created_at)}
                      {v.added_by_name ? ` · ${v.added_by_name}` : ""} {sizeText(v.bytes) && `· ${sizeText(v.bytes)}`}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {canAct && (
              <details className="doc-actions">
                <summary>{office ? "Manage" : "Edit"}</summary>
                <div className="stack" style={{ gap: "0.6rem", paddingTop: "0.5rem" }}>
                  {!d.resource_id && (
                    <form method="post" action="/api/documents/manage" className="inline-fields">
                      <input type="hidden" name="action" value="caption" />
                      <input type="hidden" name="document_id" value={d.id} />
                      <input type="hidden" name="back" value={back} />
                      <div className="field" style={{ flex: "2 1 14rem" }}>
                        <label htmlFor={`dc-${d.id}`}>Caption</label>
                        <input id={`dc-${d.id}`} name="caption" type="text" maxLength={300} defaultValue={d.caption ?? ""} />
                      </div>
                      <button className="btn btn-secondary" type="submit">Save caption</button>
                    </form>
                  )}
                  {office && (
                    <div className="inline-fields">
                      <Act id={d.id} back={back} action="visible" label={d.client_visible ? "Hide from client" : "Show to client"} />
                      {!d.important ? (
                        <Act id={d.id} back={back} action="important" label="Mark Important" />
                      ) : canUnflag ? (
                        <Act id={d.id} back={back} action="unimportant" label="Remove Important" />
                      ) : null}
                      {!d.resource_id && (
                        <form method="post" action="/api/documents/manage" className="inline-fields">
                          <input type="hidden" name="action" value="type" />
                          <input type="hidden" name="document_id" value={d.id} />
                          <input type="hidden" name="back" value={back} />
                          <label htmlFor={`dt-${d.id}`} className="visually-hidden">Type</label>
                          <select id={`dt-${d.id}`} name="type" defaultValue={d.type}>
                            {UPLOAD_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
                          </select>
                          <button className="btn btn-secondary" type="submit">Set type</button>
                        </form>
                      )}
                      <form method="post" action="/api/documents/manage" className="inline-fields">
                        <input type="hidden" name="action" value="link_job" />
                        <input type="hidden" name="document_id" value={d.id} />
                        <input type="hidden" name="back" value={back} />
                        <label htmlFor={`dj-${d.id}`} className="visually-hidden">Linked job</label>
                        <select id={`dj-${d.id}`} name="job_id" defaultValue={d.job_id ?? ""}>
                          <option value="">No job</option>
                          {jobs.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}
                        </select>
                        <button className="btn btn-secondary" type="submit">Link job</button>
                      </form>
                    </div>
                  )}
                  {office && d.url && (
                    <form method="post" action="/api/documents/manage" className="inline-fields">
                      <input type="hidden" name="action" value="set_url" />
                      <input type="hidden" name="document_id" value={d.id} />
                      <input type="hidden" name="back" value={back} />
                      <div className="field" style={{ flex: "3 1 18rem" }}>
                        <label htmlFor={`du-${d.id}`}>Web address</label>
                        <input id={`du-${d.id}`} name="url" type="url" required pattern="https://.+" defaultValue={d.url} />
                      </div>
                      <button className="btn btn-secondary" type="submit">Save address</button>
                    </form>
                  )}
                  {canVersion && <DocumentUploader documentId={d.id} label="Add a new version" maxMb={maxMb} />}
                  {!d.important || d.resource_id ? (
                    <form method="post" action="/api/documents/manage">
                      <input type="hidden" name="action" value="delete" />
                      <input type="hidden" name="document_id" value={d.id} />
                      <input type="hidden" name="back" value={back} />
                      <button className="btn btn-danger" type="submit">{d.resource_id ? "Remove from my documents" : "Delete document"}</button>
                    </form>
                  ) : (
                    <p className="muted">Important documents cannot be deleted{office ? " until Important is removed" : ""}.</p>
                  )}
                </div>
              </details>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Act({ id, back, action, label }: { id: string; back: string; action: string; label: string }) {
  return (
    <form method="post" action="/api/documents/manage">
      <input type="hidden" name="action" value={action} />
      <input type="hidden" name="document_id" value={id} />
      <input type="hidden" name="back" value={back} />
      <button className="btn btn-secondary" type="submit">{label}</button>
    </form>
  );
}

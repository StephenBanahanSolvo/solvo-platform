import { UPLOAD_TYPES } from "@/lib/doc-types";

/**
 * C10-09: the office adds a web link to a client's Documents, for example
 * the live floor-plan viewer from the Plan Redraw Service. https only.
 */
export default function DocumentLinkForm({ forUser, jobId, back }: { forUser: string; jobId?: string; back: string }) {
  const k = jobId ?? forUser;
  return (
    <details className="doc-actions">
      <summary>Add a link</summary>
      <form method="post" action="/api/documents/manage" className="stack" style={{ gap: "0.6rem", paddingTop: "0.5rem" }}>
        <input type="hidden" name="action" value="add_link" />
        <input type="hidden" name="for_user" value={forUser} />
        {jobId && <input type="hidden" name="job_id" value={jobId} />}
        <input type="hidden" name="back" value={back} />
        <div className="field">
          <label htmlFor={`lt-${k}`}>Title</label>
          <input id={`lt-${k}`} name="title" type="text" required maxLength={200} placeholder="Floor plans (live viewer)" />
        </div>
        <div className="field">
          <label htmlFor={`lu-${k}`}>Web address</label>
          <input id={`lu-${k}`} name="url" type="url" required maxLength={2000} pattern="https://.+" placeholder="https://" />
        </div>
        <div className="inline-fields">
          <div className="field">
            <label htmlFor={`ly-${k}`}>Type</label>
            <select id={`ly-${k}`} name="type" defaultValue="floor_plan">
              {UPLOAD_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
          </div>
          <div className="field" style={{ flex: "2 1 14rem" }}>
            <label htmlFor={`lc-${k}`}>Caption (optional)</label>
            <input id={`lc-${k}`} name="caption" type="text" maxLength={300} />
          </div>
        </div>
        <label className="check"><input type="checkbox" name="hidden" value="1" /> Hide from the client for now</label>
        <div><button className="btn btn-secondary" type="submit">Add the link</button></div>
      </form>
    </details>
  );
}

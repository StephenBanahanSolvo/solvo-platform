import Link from "next/link";
import DocumentUploader from "@/components/DocumentUploader";
import { requireOfficePage } from "@/lib/authz";
import { formatDay } from "@/lib/availability";
import { opensInApp, sizeText } from "@/lib/doc-types";
import { documentMaxBytes } from "@/lib/documents";
import { listResources } from "@/lib/resources";

export const dynamic = "force-dynamic";
export const metadata = { title: "Resources" };

/**
 * A12: Steve's library. Upload an item (it starts hidden), then publish it.
 * Replacing the file updates it for everyone who saved it (C21-03).
 */
export default async function AdminResourcesPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireOfficePage();
  const { ok, error } = await searchParams;
  const [items, maxBytes] = await Promise.all([listResources({ publishedOnly: false }), documentMaxBytes()]);
  const maxMb = Math.round(maxBytes / 1024 / 1024);
  return (
    <div className="stack">
      <h1>Resources</h1>
      <p className="muted">
        The library every account can open at <Link href="/resources">/resources</Link>. New items start hidden; publish them when ready.
      </p>
      {ok && <div className="msg msg-ok" role="status">{ok}</div>}
      {error && <div className="msg msg-error" role="alert">{error}</div>}
      {items.length > 0 && (
        <ul className="doc-list">
          {items.map((r) => (
            <li key={r.id} className="doc-item">
              <div className="doc-head">
                {r.published ? <span className="pill pill-completed">Published</span> : <span className="pill pill-cancelled">Hidden</span>}
                {r.media_id ? (
                  <a className="doc-title" href={`/m/${r.media_id}`} {...(r.mime && opensInApp(r.mime) ? { target: "_blank", rel: "noreferrer" } : {})}>{r.title}</a>
                ) : (
                  <span className="doc-title">{r.title}</span>
                )}
              </div>
              <p className="muted doc-meta">
                {r.category || "General"} · updated {formatDay(r.updated_at)}
                {r.bytes ? ` · ${sizeText(r.bytes)}` : ""}
              </p>
              <div className="btn-row" style={{ marginTop: "0.5rem" }}>
                <form method="post" action="/api/admin/resources">
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="action" value={r.published ? "hide" : "publish"} />
                  <button className="btn btn-secondary" type="submit">{r.published ? "Hide" : "Publish"}</button>
                </form>
              </div>
              <details className="doc-actions">
                <summary>Edit</summary>
                <form method="post" action="/api/admin/resources" className="stack" style={{ gap: "0.5rem", paddingTop: "0.5rem" }}>
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="action" value="edit" />
                  <div className="field">
                    <label htmlFor={`t-${r.id}`}>Title</label>
                    <input id={`t-${r.id}`} name="title" type="text" maxLength={200} defaultValue={r.title} required />
                  </div>
                  <div className="field">
                    <label htmlFor={`d-${r.id}`}>Description</label>
                    <textarea id={`d-${r.id}`} name="description" rows={2} maxLength={1000} defaultValue={r.description ?? ""} />
                  </div>
                  <div className="inline-fields">
                    <div className="field">
                      <label htmlFor={`c-${r.id}`}>Category</label>
                      <input id={`c-${r.id}`} name="category" type="text" maxLength={60} defaultValue={r.category ?? ""} />
                    </div>
                    <div className="field">
                      <label htmlFor={`o-${r.id}`}>Order</label>
                      <input id={`o-${r.id}`} name="sort_order" type="number" defaultValue={r.sort_order} style={{ width: "6rem" }} />
                    </div>
                  </div>
                  <div><button className="btn btn-secondary" type="submit">Save</button></div>
                </form>
                <div style={{ paddingTop: "0.75rem" }}>
                  <DocumentUploader target="resource" resourceId={r.id} label="Replace the file" maxMb={maxMb} />
                </div>
                <form method="post" action="/api/admin/resources" style={{ paddingTop: "0.75rem" }}>
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="action" value="delete" />
                  <button className="btn btn-danger" type="submit">Delete (also removes it from clients&apos; saved documents)</button>
                </form>
              </details>
            </li>
          ))}
        </ul>
      )}
      <section className="card stack">
        <h2>Add an item</h2>
        <DocumentUploader target="resource" label="Choose the file and upload" maxMb={maxMb} />
      </section>
    </div>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { formatDay } from "@/lib/availability";
import { db } from "@/lib/db";
import DocumentList from "@/components/DocumentList";
import DocumentUploader from "@/components/DocumentUploader";
import { DOC_TYPES, documentMaxBytes, listDocuments, listReports } from "@/lib/documents";
import { allowance } from "@/lib/storage";

export const dynamic = "force-dynamic";
export const metadata = { title: "Photos and documents" };

type M = { id: string; kind: string; tag: string | null; caption: string | null; created_at: number; job_id: string; job_name: string };
const TAG: Record<string, string> = { before: "Before", during: "During", after: "After" };

/**
 * C10: every photo and video on the client's jobs, grouped by job (default)
 * or by date, filterable to photos or videos, with before/after labels and
 * download. Only what the client may see: their own uploads and staff media
 * left visible (BR-37). House photos live on My house.
 */
export default async function GalleryPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; kind?: string; tab?: string; type?: string; job?: string; important?: string; ok?: string; error?: string }>;
}) {
  const user = await currentUser();
  if (!user) redirect("/login");
  const sp = await searchParams;
  if (sp.tab === "documents") return <Documents userId={user.id} sp={sp} />;
  const { view: v, kind: k } = sp;
  const view = v === "date" ? "date" : "job";
  const kind = k === "photo" || k === "video" ? k : "all";
  const d = await db();
  const { results } = await d
    .prepare(
      `SELECT m.id, m.kind, m.tag, m.caption, m.created_at, j.id AS job_id, j.name AS job_name
         FROM media m JOIN jobs j ON j.id = m.job_id
        WHERE j.user_id = ? AND m.upload_state = 'complete' AND m.client_visible = 1
          AND m.kind IN ('photo','video') AND (? = 'all' OR m.kind = ?)
          AND m.id IS NOT j.receipt_media_id
        ORDER BY m.created_at DESC`,
    )
    .bind(user.id, kind, kind)
    .all<M>();
  const items = results ?? [];
  const groups = new Map<string, { title: React.ReactNode; items: M[] }>();
  for (const m of items) {
    const key = view === "job" ? m.job_id : formatDay(m.created_at);
    if (!groups.has(key))
      groups.set(key, { title: view === "job" ? <Link className="mono" href={`/jobs/${m.job_id}`}>{m.job_name}</Link> : key, items: [] });
    groups.get(key)!.items.push(m);
  }
  const q = (o: Record<string, string>) => `/gallery?${new URLSearchParams({ view, kind, ...o })}`;

  return (
    <div className="stack">
      <h1>Photos and documents</h1>
      <Tabs active="photos" />
      <div className="btn-row">
        <Link className={`btn ${view === "job" ? "btn-primary" : "btn-secondary"}`} href={q({ view: "job" })}>By job</Link>
        <Link className={`btn ${view === "date" ? "btn-primary" : "btn-secondary"}`} href={q({ view: "date" })}>By date</Link>
        <span className="muted">Show:</span>
        {(["all", "photo", "video"] as const).map((x) => (
          <Link key={x} className={`btn ${kind === x ? "btn-primary" : "btn-secondary"}`} href={q({ kind: x })}>
            {x === "all" ? "Everything" : x === "photo" ? "Photos" : "Videos"}
          </Link>
        ))}
      </div>
      {!items.length ? (
        <div className="card empty"><p>No photos or videos on your jobs yet. Photos of your house are on <Link href="/house">My house</Link>.</p></div>
      ) : (
        [...groups.values()].map((g, i) => (
          <section key={i} className="card stack">
            <h2 style={{ fontSize: "1rem" }}>{g.title}</h2>
            <div className="media-grid">
              {g.items.map((m) => (
                <figure key={m.id} className="media-tile">
                  <a href={`/m/${m.id}`} target="_blank" rel="noreferrer" aria-label={`Open ${m.kind} full size`}>
                    {m.kind === "photo" ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={`/m/${m.id}`} alt={m.caption ?? (m.tag ? `${TAG[m.tag]} photo` : "Job photo")} loading="lazy" />
                    ) : (
                      <video preload="metadata" muted playsInline src={`/m/${m.id}`} />
                    )}
                  </a>
                  <figcaption>
                    {m.tag && <span className="pill pill-completed">{TAG[m.tag]}</span>}
                    <a href={`/m/${m.id}?download=1`}>Download</a>
                  </figcaption>
                </figure>
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}

function Tabs({ active }: { active: "photos" | "documents" }) {
  return (
    <nav className="tabs" aria-label="Photos and documents">
      <Link href="/gallery" aria-current={active === "photos" ? "page" : undefined}>Photos and videos</Link>
      <Link href="/gallery?tab=documents" aria-current={active === "documents" ? "page" : undefined}>Documents</Link>
    </nav>
  );
}

/**
 * C10-06..08: the client's documents and job reports, filterable by type,
 * job and Important. Only documents switched to "Visible to client".
 */
async function Documents({ userId, sp }: { userId: string; sp: { type?: string; job?: string; important?: string; ok?: string; error?: string } }) {
  const [allDocs, allReports, maxBytes, a] = await Promise.all([
    listDocuments(userId, { forClient: true }),
    listReports(userId),
    documentMaxBytes(),
    allowance(userId),
  ]);
  const type = DOC_TYPES.some((t) => t.key === sp.type) ? sp.type! : "";
  const job = sp.job ?? "";
  const important = sp.important === "1";
  const docs = allDocs.filter((d) => (!type || d.type === type) && (!job || d.job_id === job) && (!important || d.important));
  const reports = important || (type && type !== "job_report") ? [] : allReports.filter((r) => !job || r.job_id === job);
  const shownDocs = type === "job_report" ? [] : docs;
  const jobs = new Map<string, string>();
  for (const d of allDocs) if (d.job_id && d.job_name) jobs.set(d.job_id, d.job_name);
  for (const r of allReports) jobs.set(r.job_id, r.job_name);
  const over = a.used >= a.quota;
  return (
    <div className="stack">
      <h1>Photos and documents</h1>
      <Tabs active="documents" />
      {sp.ok && <div className="msg msg-ok" role="status">{sp.ok}</div>}
      {sp.error && <div className="msg msg-error" role="alert">{sp.error}</div>}
      <form method="get" action="/gallery" className="inline-fields" style={{ alignItems: "flex-end" }}>
        <input type="hidden" name="tab" value="documents" />
        <div className="field">
          <label htmlFor="f-type">Type</label>
          <select id="f-type" name="type" defaultValue={type}>
            <option value="">All types</option>
            {DOC_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="f-job">Job</label>
          <select id="f-job" name="job" defaultValue={job}>
            <option value="">All jobs</option>
            {[...jobs].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </div>
        <label className="checkbox" style={{ marginBottom: 0 }}>
          <input type="checkbox" name="important" value="1" defaultChecked={important} />
          <span>Important only</span>
        </label>
        <button className="btn btn-secondary" type="submit">Filter</button>
      </form>
      <section className="card stack" id="documents">
        <DocumentList docs={shownDocs} reports={reports} viewerId={userId} mode="client" back="/gallery" maxMb={Math.round(maxBytes / 1024 / 1024)} />
      </section>
      <section className="card stack">
        <h2>Add a document</h2>
        <p className="muted">
          For example a warranty, an appliance manual or a floor plan. Your uploads count towards your storage allowance; documents from Solvo and saved{" "}
          <Link href="/resources">resources</Link> do not.
        </p>
        {over ? (
          <div className="msg msg-error" role="alert">You are over your storage allowance. Your files are safe, but delete something before adding more.</div>
        ) : (
          <DocumentUploader maxMb={Math.round(maxBytes / 1024 / 1024)} />
        )}
      </section>
    </div>
  );
}

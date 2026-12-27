import Link from "next/link";
import { currentUser } from "@/lib/auth";
import { opensInApp, sizeText } from "@/lib/doc-types";
import { listResources, savedResourceIds } from "@/lib/resources";

export const dynamic = "force-dynamic";
export const metadata = { title: "Resources" };

/**
 * C21: Steve's library of guides and checklists. Visitors see titles and
 * descriptions; every signed-in account, free or member, can open, download
 * and save an item to their documents (a link, so it uses no allowance).
 */
export default async function ResourcesPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { ok, error } = await searchParams;
  const user = await currentUser();
  const [items, saved] = await Promise.all([
    listResources({ publishedOnly: true }),
    user ? savedResourceIds(user.id) : Promise.resolve(new Set<string>()),
  ]);
  const groups = new Map<string, typeof items>();
  for (const r of items) {
    const k = r.category || "General";
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(r);
  }

  return (
    <div className="stack" id="documents">
      <h1>Resources</h1>
      <p className="muted">Guides and checklists for looking after your home, free to every Solvo account.</p>
      {ok && <div className="msg msg-ok" role="status">{ok} <Link href="/gallery?tab=documents">See your documents</Link></div>}
      {error && <div className="msg msg-error" role="alert">{error}</div>}
      {!user && (
        <div className="msg msg-info" role="status">
          <Link href="/signup">Create a free account</Link> to download these, or <Link href="/login">sign in</Link>.
        </div>
      )}
      {!items.length ? (
        <div className="card empty"><p>Nothing in the library yet.</p></div>
      ) : (
        [...groups].map(([cat, list]) => (
          <section key={cat} className="stack">
            <h2>{cat}</h2>
            <ul className="doc-list">
              {list.map((r) => (
                <li key={r.id} className="doc-item">
                  <div className="doc-head">
                    {user && r.media_id ? (
                      <a className="doc-title" href={`/m/${r.media_id}`} {...(r.mime && opensInApp(r.mime) ? { target: "_blank", rel: "noreferrer" } : {})}>
                        {r.title}
                      </a>
                    ) : (
                      <span className="doc-title">{r.title}</span>
                    )}
                  </div>
                  {r.description && <p className="doc-caption">{r.description}</p>}
                  {user ? (
                    <div className="btn-row" style={{ marginTop: "0.5rem" }}>
                      {r.media_id && <a className="btn btn-secondary" href={`/m/${r.media_id}?download=1`}>Download{r.bytes ? ` (${sizeText(r.bytes)})` : ""}</a>}
                      {saved.has(r.id) ? (
                        <span className="muted">Saved to your documents</span>
                      ) : (
                        <form method="post" action="/api/documents/manage">
                          <input type="hidden" name="action" value="save_resource" />
                          <input type="hidden" name="resource_id" value={r.id} />
                          <input type="hidden" name="back" value="/resources" />
                          <button className="btn btn-secondary" type="submit">Save to my documents</button>
                        </form>
                      )}
                    </div>
                  ) : (
                    <p className="muted doc-meta"><Link href="/signup">Create a free account to download</Link></p>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}

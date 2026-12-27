import { dmyHm } from "@/lib/dates";
import Link from "next/link";
import { isOffice } from "@/lib/authz";
import { ATTACH_ACCEPT } from "@/lib/attachment-types";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import ThreadStatus from "@/components/ThreadStatus";
import { excerpt } from "@/lib/markdown";

export const dynamic = "force-dynamic";
export const metadata = { title: "Product development" };

function when(unix: number): string {
  return dmyHm(unix);
}

const OPEN_STATES = ["Open", "In progress", "Proposed"];

export default async function ProductPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string; ok?: string }>;
}) {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (!isOffice(user)) redirect("/dashboard?denied=1");

  const { show, ok } = await searchParams;
  const showClosed = show === "closed";

  const d = await db();
  const { results: threads } = await d
    .prepare(
      `SELECT t.*,
              (SELECT COUNT(*) FROM thread_messages m WHERE m.thread_id = t.id) AS posts,
              (SELECT body FROM thread_messages m WHERE m.thread_id = t.id
                ORDER BY created_at LIMIT 1) AS first_body
         FROM threads t
        WHERE t.status ${showClosed ? "NOT IN" : "IN"} ('Open','In progress','Proposed')
        ORDER BY t.last_post_at DESC`,
    )
    .all<{
      id: string;
      ref: string;
      title: string;
      kind: string;
      status: string;
      priority: string;
      opened_by_name: string | null;
      last_post_at: number;
      posts: number;
      first_body: string | null;
    }>();

  const counts = await d
    .prepare(
      `SELECT
         SUM(CASE WHEN status IN ('Open','In progress','Proposed') THEN 1 ELSE 0 END) AS open,
         SUM(CASE WHEN status NOT IN ('Open','In progress','Proposed') THEN 1 ELSE 0 END) AS closed
       FROM threads`,
    )
    .first<{ open: number | null; closed: number | null }>();

  return (
    <div className="stack">
      <div>
        <h1>Product development</h1>
        <p>
          Raise a change, a feature, a bug or a question. Each one opens a
          thread that whoever picks the work up will reply in, until there is
          something for you to accept.
        </p>
      </div>

      {ok && (
        <div className="msg msg-ok" role="status">
          {ok}
        </div>
      )}

      <div className="card">
        <h2>Raise a request</h2>
        <form
          method="post"
          action="/api/product/threads"
          encType="multipart/form-data"
          className="stack"
        >
          <div className="field">
            <label htmlFor="title">Title</label>
            <p className="hint">One line. What do you want to be different?</p>
            <input id="title" name="title" type="text" required maxLength={160} />
          </div>

          <div className="grid">
            <div className="field">
              <label htmlFor="kind">Type</label>
              <select id="kind" name="kind" defaultValue="feature">
                <option value="feature">Feature — something new</option>
                <option value="change">Change — something different</option>
                <option value="bug">Bug — something broken</option>
                <option value="question">Question</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="priority">Priority</label>
              <select id="priority" name="priority" defaultValue="Normal">
                <option value="Low">Low</option>
                <option value="Normal">Normal</option>
                <option value="High">High</option>
              </select>
            </div>
          </div>

          <div className="field">
            <label htmlFor="body">Detail</label>
            <p className="hint">
              Markdown works: <code>**bold**</code>, <code>- lists</code>,{" "}
              <code>### headings</code>, <code>`code`</code>.
            </p>
            <textarea id="body" name="body" rows={8} required />
          </div>

          <div className="field">
            <label htmlFor="files">Screenshots, mock-ups or PDFs</label>
            <p className="hint">
              Optional. Images, video or PDFs, up to 6 files, 25 MB each. They are
              attached to this first message.
            </p>
            <input
              id="files"
              name="files"
              type="file"
              accept={ATTACH_ACCEPT}
              multiple
            />
          </div>

          <button className="btn btn-primary" type="submit">
            Open the thread
          </button>
        </form>
      </div>

      <section>
        <div
          style={{
            display: "flex",
            gap: "0.75rem",
            alignItems: "baseline",
            flexWrap: "wrap",
          }}
        >
          <h2 style={{ marginBottom: 0 }}>
            {showClosed ? "Closed" : "Open"} threads ({threads?.length ?? 0})
          </h2>
          <Link href={showClosed ? "/admin/product" : "/admin/product?show=closed"}>
            {showClosed
              ? `Show open (${counts?.open ?? 0})`
              : `Show closed (${counts?.closed ?? 0})`}
          </Link>
        </div>

        {!threads?.length ? (
          <div className="card empty">
            <p>
              {showClosed
                ? "Nothing has been closed yet."
                : "No open threads. Raise the first one above."}
            </p>
          </div>
        ) : (
          <div className="stack">
            {threads.map((t) => (
              <Link
                key={t.id}
                href={`/admin/product/${t.id}`}
                className="card thread-row"
              >
                <div className="thread-row-head">
                  <span className="mono muted">{t.ref}</span>
                  <ThreadStatus status={t.status} />
                  <span className={`pill pill-kind-${t.kind}`}>{t.kind}</span>
                  {t.priority === "High" && (
                    <span className="pill pill-requested">
                      <span aria-hidden="true">▲</span>High
                    </span>
                  )}
                </div>
                <h3 style={{ margin: "0.4rem 0 0.25rem" }}>{t.title}</h3>
                <p className="muted" style={{ margin: 0 }}>
                  {excerpt(t.first_body ?? "")}
                </p>
                <p className="muted" style={{ margin: "0.4rem 0 0", fontSize: "0.82rem" }}>
                  {t.opened_by_name ?? "Someone"} · {t.posts} post
                  {t.posts === 1 ? "" : "s"} · last activity {when(t.last_post_at)}
                </p>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

import { dmyHm } from "@/lib/dates";
import Link from "next/link";
import { isOffice } from "@/lib/authz";
import { redirect, notFound } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import ThreadStatus from "@/components/ThreadStatus";
import { renderMarkdown } from "@/lib/markdown";
import { ATTACH_ACCEPT } from "@/lib/attachment-types";
import { fileSize } from "@/lib/format";
import AttachmentUploader from "@/components/AttachmentUploader";

export const dynamic = "force-dynamic";

function when(unix: number): string {
  return dmyHm(unix);
}

export default async function ThreadPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (!isOffice(user)) redirect("/dashboard?denied=1");

  const { id } = await params;
  const { ok, error } = await searchParams;

  const d = await db();
  const thread = await d
    .prepare("SELECT * FROM threads WHERE id = ?")
    .bind(id)
    .first<{
      id: string;
      ref: string;
      title: string;
      kind: string;
      status: string;
      priority: string;
      opened_by_name: string | null;
      created_at: number;
    }>();
  if (!thread) notFound();

  const { results: messages } = await d
    .prepare(
      "SELECT * FROM thread_messages WHERE thread_id = ? ORDER BY created_at",
    )
    .bind(id)
    .all<{
      id: string;
      author_name: string;
      author_kind: string;
      body: string;
      is_proposal: number;
      created_at: number;
    }>();

  const { results: attachments } = await d
    .prepare(
      `SELECT id, message_id, kind, mime, bytes, caption FROM media
        WHERE thread_id = ? AND upload_state = 'complete' ORDER BY created_at`,
    )
    .bind(id)
    .all<{
      id: string;
      message_id: string | null;
      kind: string;
      mime: string;
      bytes: number | null;
      caption: string | null;
    }>();

  const byMessage = new Map<string, NonNullable<typeof attachments>>();
  const unattached: NonNullable<typeof attachments> = [];
  for (const a of attachments ?? []) {
    // A row with no message_id would otherwise be invisible for ever.
    if (!a.message_id) {
      unattached.push(a);
      continue;
    }
    if (!byMessage.has(a.message_id)) byMessage.set(a.message_id, []);
    byMessage.get(a.message_id)!.push(a);
  }

  const isClosed = ["Accepted", "Declined", "Done"].includes(thread.status);
  const awaitingDecision = thread.status === "Proposed";

  return (
    <div className="stack">
      <Link className="backlink" href="/admin/product">
        <span aria-hidden="true">&larr;</span> Back to all threads
      </Link>

      <div>
        <div className="thread-row-head">
          <span className="mono muted">{thread.ref}</span>
          <ThreadStatus status={thread.status} />
          <span className={`pill pill-kind-${thread.kind}`}>{thread.kind}</span>
          {thread.priority === "High" && (
            <span className="pill pill-requested">
              <span aria-hidden="true">▲</span>High
            </span>
          )}
        </div>
        <h1 style={{ marginTop: "0.5rem" }}>{thread.title}</h1>
        <p className="muted">
          Opened by {thread.opened_by_name ?? "someone"} on {when(thread.created_at)}
        </p>
      </div>

      {ok && (
        <div className="msg msg-ok" role="status">
          {ok}
        </div>
      )}
      {error && (
        <div className="msg msg-error" role="alert">
          {error}
        </div>
      )}

      {awaitingDecision && (
        <div className="msg msg-info" role="status">
          <p style={{ marginBottom: "0.75rem" }}>
            <strong>A proposal is waiting for your decision.</strong> Read the
            message marked <em>Proposal</em> below, then accept it or send it
            back with a comment.
          </p>
          <div className="btn-row">
            <form method="post" action="/api/product/threads/status">
              <input type="hidden" name="thread_id" value={thread.id} />
              <input type="hidden" name="status" value="Accepted" />
              <button className="btn btn-primary" type="submit">
                Accept this proposal
              </button>
            </form>
            <form method="post" action="/api/product/threads/status">
              <input type="hidden" name="thread_id" value={thread.id} />
              <input type="hidden" name="status" value="Open" />
              <button className="btn btn-secondary" type="submit">
                Send back for changes
              </button>
            </form>
          </div>
        </div>
      )}

      <section className="stack">
        {(messages ?? []).map((m) => {
          const atts = byMessage.get(m.id) ?? [];
          return (
            <article
              key={m.id}
              className={`card message message-${m.author_kind}${m.is_proposal ? " message-proposal" : ""}`}
            >
              <header className="message-head">
                <strong>{m.author_name}</strong>
                <span className={`pill pill-who-${m.author_kind}`}>
                  {m.author_kind === "dev"
                    ? "Dev"
                    : m.author_kind === "system"
                      ? "System"
                      : "Admin"}
                </span>
                {m.is_proposal === 1 && (
                  <span className="pill pill-proposed">
                    <span aria-hidden="true">◆</span>Proposal
                  </span>
                )}
                <span className="muted" style={{ marginLeft: "auto", fontSize: "0.82rem" }}>
                  {when(m.created_at)}
                </span>
              </header>

              <div
                className="prose"
                dangerouslySetInnerHTML={{ __html: renderMarkdown(m.body) }}
              />

              {atts.length > 0 && (
                <div className="attachments">
                  {atts.map((a) =>
                    a.kind === "photo" ? (
                      <figure key={a.id}>
                        <a href={`/m/${a.id}`} target="_blank" rel="noreferrer">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={`/m/${a.id}`} alt={a.caption || "Attached screenshot"} loading="lazy" decoding="async" />
                        </a>
                        <figcaption className="muted">
                          {a.caption || "Screenshot"}
                          {a.bytes ? ` · ${fileSize(a.bytes)}` : ""} ·{" "}
                          <a href={`/m/${a.id}`} target="_blank" rel="noreferrer">
                            Open full size
                          </a>
                        </figcaption>
                      </figure>
                    ) : a.kind === "document" ? (
                      <figure key={a.id}>
                        <a
                          className="doc-card"
                          href={`/m/${a.id}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <span className="doc-badge" aria-hidden="true">
                            PDF
                          </span>
                          <span className="doc-name">{a.caption || "Document"}</span>
                        </a>
                        <figcaption className="muted">
                          {a.bytes ? `${fileSize(a.bytes)} · ` : ""}
                          <a href={`/m/${a.id}`} target="_blank" rel="noreferrer">
                            Open
                          </a>{" "}
                          ·{" "}
                          <a href={`/m/${a.id}?download=1`}>Download</a>
                        </figcaption>
                      </figure>
                    ) : (
                      <figure key={a.id}>
                        <video src={`/m/${a.id}`} controls />
                        <figcaption className="muted">
                          {a.caption || "Recording"}
                          {a.bytes ? ` · ${fileSize(a.bytes)}` : ""}
                        </figcaption>
                      </figure>
                    ),
                  )}
                </div>
              )}
            </article>
          );
        })}
      </section>

      {isClosed ? (
        <div className="card">
          <p className="muted" style={{ marginBottom: "0.75rem" }}>
            This thread is {thread.status.toLowerCase()}. Reopen it if there is
            more to say.
          </p>
          <form method="post" action="/api/product/threads/status">
            <input type="hidden" name="thread_id" value={thread.id} />
            <input type="hidden" name="status" value="Open" />
            <button className="btn btn-secondary" type="submit">
              Reopen
            </button>
          </form>
        </div>
      ) : (
        <div className="card">
          <h2>Reply</h2>
          <form
            method="post"
            action="/api/product/messages"
            encType="multipart/form-data"
            className="stack"
          >
            <input type="hidden" name="thread_id" value={thread.id} />
            <div className="field">
              <label htmlFor="body">Your message</label>
              <p className="hint">Markdown works.</p>
              <textarea id="body" name="body" rows={6} required />
            </div>
            <div className="field">
              <label htmlFor="reply-files">Screenshots, mock-ups or PDFs</label>
              <p className="hint">
                Optional. Images, video or PDFs, up to 6 files, 25 MB each.
              </p>
              <input
                id="reply-files"
                name="files"
                type="file"
                accept={ATTACH_ACCEPT}
                multiple
              />
            </div>
            <div className="btn-row">
              <button className="btn btn-primary" type="submit">
                Post reply
              </button>
              <label className="checkbox" style={{ marginBottom: 0, alignItems: "center" }}>
                <input type="checkbox" name="is_proposal" value="1" />
                <span>
                  This is a proposal — ask for a decision
                </span>
              </label>
            </div>
          </form>
        </div>
      )}

      {unattached.length > 0 && (
        <div className="card">
          <h2>Other attachments</h2>
          <p className="muted">Added to the thread rather than to a message.</p>
          <div className="attachments" style={{ borderTop: "none", paddingTop: 0 }}>
            {unattached.map((a) => (
              <figure key={a.id}>
                <a href={`/m/${a.id}`} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/m/${a.id}`} alt={a.caption || "Attachment"} loading="lazy" decoding="async" />
                </a>
                <figcaption className="muted">{a.caption || "Attachment"}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      )}

      <div className="card">
        <h2>Attach a screenshot, mock-up or PDF</h2>
        <p className="muted">
          Attachments are added to the most recent message in this thread.
        </p>
        <AttachmentUploader threadId={thread.id} />
      </div>

      {!isClosed && (
        <div className="card">
          <h2>Thread status</h2>
          <div className="btn-row">
            {(["Open", "In progress", "Done", "Declined"] as const)
              .filter((s) => s !== thread.status)
              .map((s) => (
                <form key={s} method="post" action="/api/product/threads/status">
                  <input type="hidden" name="thread_id" value={thread.id} />
                  <input type="hidden" name="status" value={s} />
                  <button className="btn btn-secondary" type="submit">
                    Mark {s.toLowerCase()}
                  </button>
                </form>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}

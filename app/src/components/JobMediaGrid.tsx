import type { JobMedia } from "@/lib/jobview";

const TAG_WORDS: Record<string, string> = { before: "Before", during: "During", after: "After" };

/**
 * A job's photos, videos and voice notes (C14-01, C10-03). Server-rendered;
 * the files themselves come through /m/[id], which re-checks who may see them.
 * Staff see a "Hidden from client" label on items the client cannot see.
 */
export default function JobMediaGrid({
  media,
  showVisibility = false,
  empty = "No photos, videos or voice notes yet.",
  captionFor,
  captionBack = "/house",
}: {
  media: JobMedia[];
  showVisibility?: boolean;
  empty?: string;
  /** A6-11: render a caption form on items this user owns (clients caption their own only). */
  captionFor?: string;
  captionBack?: string;
}) {
  if (!media.length) return <p className="muted">{empty}</p>;
  const audio = media.filter((m) => m.kind === "audio");
  const visual = media.filter((m) => m.kind === "photo" || m.kind === "video");
  return (
    <div className="stack">
      {audio.map((m, i) => (
        <div key={m.id}>
          <p className="muted" style={{ marginBottom: "0.25rem" }}>
            Voice note {audio.length > 1 ? i + 1 : ""}
          </p>
          <audio controls preload="none" src={`/m/${m.id}`} style={{ width: "100%" }} />
        </div>
      ))}
      {visual.length > 0 && (
        <div className="media-grid">
          {visual.map((m) => (
            <figure key={m.id} className="media-tile">
              {m.kind === "photo" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/m/${m.id}`} alt={m.caption ?? (m.tag ? `${TAG_WORDS[m.tag]} photo` : "Job photo")} loading="lazy" />
              ) : (
                <video preload="metadata" muted playsInline src={`/m/${m.id}`} />
              )}
              {(m.tag || m.important || m.caption || (showVisibility && !m.client_visible)) && (
                <figcaption>
                  {m.tag && <span className="pill pill-completed">{TAG_WORDS[m.tag]}</span>}{" "}
                  {m.important ? <span className="pill pill-cancelled"><span aria-hidden="true">★</span>Important</span> : null}{" "}
                  {showVisibility && !m.client_visible && <span className="pill pill-cancelled">Hidden from client</span>}
                  {m.caption && <div className="muted">{m.caption}</div>}
                </figcaption>
              )}
              {captionFor && m.owner_user_id === captionFor && (
                <form method="post" action="/api/media/manage" className="inline-fields">
                  <input type="hidden" name="action" value="caption" />
                  <input type="hidden" name="media_id" value={m.id} />
                  <input type="hidden" name="back" value={captionBack} />
                  <label htmlFor={`cap-${m.id}`} className="visually-hidden">Caption</label>
                  <input id={`cap-${m.id}`} name="caption" type="text" maxLength={300} defaultValue={m.caption ?? ""} placeholder="Add a caption" />
                  <button className="btn btn-secondary" type="submit">Save</button>
                </form>
              )}
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}

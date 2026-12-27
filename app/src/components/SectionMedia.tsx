import { fileSize } from "@/lib/format";
import type { MediaRow } from "@/lib/house";
import DeleteMediaButton from "./DeleteMediaButton";

/**
 * A grid of photos/video with per-item move and delete.
 *
 * Server-rendered on purpose: the controls are ordinary form posts, so they
 * work before any JavaScript loads. Only the delete confirmation needs the
 * client.
 *
 * `readOnly` drops the move and delete controls entirely rather than
 * disabling them — the admin's view of a client's house renders no way to
 * change it at all.
 */
export default function SectionMedia({
  items,
  sections,
  currentSectionId,
  readOnly = false,
}: {
  items: MediaRow[];
  sections: { id: string; name: string }[];
  currentSectionId: string | null;
  readOnly?: boolean;
}) {
  if (!items.length) {
    return (
      <p className="muted">
        No photos here yet.
      </p>
    );
  }

  return (
    <div className="grid">
      {items.map((m) => (
        <figure key={m.id} className="media-item">
          {m.kind === "photo" ? (
            <a href={`/m/${m.id}`} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/m/${m.id}`} alt={m.caption || "Photo of the house"} loading="lazy" decoding="async" />
            </a>
          ) : (
            <video preload="metadata" muted playsInline src={`/m/${m.id}`} />
          )}

          <figcaption className="muted">
            {m.important ? <span className="pill pill-cancelled"><span aria-hidden="true">★</span>Important</span> : null}{" "}
            {m.caption || (m.kind === "photo" ? "Photo" : "Video")}
            {m.bytes ? ` · ${fileSize(m.bytes)}` : ""}
          </figcaption>

          {/* A6-11: the owner captions their own items. */}
          {!readOnly && (
            <form method="post" action="/api/media/manage" className="inline-fields">
              <input type="hidden" name="action" value="caption" />
              <input type="hidden" name="media_id" value={m.id} />
              <input type="hidden" name="back" value="/house" />
              <label htmlFor={`cap-${m.id}`} className="visually-hidden">Caption</label>
              <input id={`cap-${m.id}`} name="caption" type="text" maxLength={300} defaultValue={m.caption ?? ""} placeholder="Add a caption, e.g. Kitchen, under the sink" />
              <button className="btn btn-secondary" type="submit">Save</button>
            </form>
          )}

          {!readOnly && (
          <div className="media-actions">
            {sections.length > 0 && (
              <form method="post" action="/api/media/manage" className="move-form">
                <input type="hidden" name="action" value="move" />
                <input type="hidden" name="media_id" value={m.id} />
                <label htmlFor={`move-${m.id}`} className="visually-hidden">
                  Move this item to another area
                </label>
                <select
                  id={`move-${m.id}`}
                  name="section_id"
                  defaultValue={currentSectionId ?? ""}
                >
                  <option value="">Unsorted</option>
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <button className="btn btn-secondary" type="submit">
                  Move
                </button>
              </form>
            )}

            {!m.important && <DeleteMediaButton mediaId={m.id} />}
          </div>
          )}
        </figure>
      ))}
    </div>
  );
}

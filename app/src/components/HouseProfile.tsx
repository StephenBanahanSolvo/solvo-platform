import Fold from "@/components/Fold";
import MediaUploader from "@/components/MediaUploader";
import SectionMedia from "@/components/SectionMedia";
import { fileSize } from "@/lib/format";
import {
  BASIC_FIELDS,
  PROSE_FIELDS,
  displayValue,
  type HouseData,
} from "@/lib/house";

/**
 * The house profile, rendered either as the client's own editable page or as
 * a read-only copy for the admin.
 *
 * One component on purpose. Steve needs to see what the client sees, and the
 * only way to keep that true over time is for both views to come out of the
 * same markup and the same field lists (`BASIC_FIELDS`, `PROSE_FIELDS`). A
 * second hand-maintained admin template would start identical and drift the
 * first time a field is added.
 *
 * Read-only is a different render, not disabled inputs: there are no forms,
 * no uploaders, no move/delete controls and no save buttons in the output at
 * all, so there is nothing to re-enable from the browser. The write routes
 * enforce ownership independently — this component is presentation.
 */
export default function HouseProfile({
  data,
  readOnly = false,
  openId,
}: {
  data: HouseData;
  readOnly?: boolean;
  /** X-21: the area just saved opens; the rest start folded. */
  openId?: string;
}) {
  const { property: p, propertyId, sections, media, usedBytes, quota, maxSeconds } = data;
  const v = (k: string) => (p[k] === null || p[k] === undefined ? "" : String(p[k]));
  const unsorted = media.filter((m) => !m.section_id);

  const nothingYet = <span className="muted">Not filled in</span>;

  return (
    <>
      {readOnly ? (
        <div className="card stack">
          <h2>The whole house</h2>
          <dl className="readout">
            {PROSE_FIELDS.map((f) => (
              <div key={f.key}>
                <dt>{f.label}</dt>
                <dd>
                  {displayValue(p, f) ? (
                    <span className="prose-value">{v(f.key)}</span>
                  ) : (
                    nothingYet
                  )}
                </dd>
              </div>
            ))}
          </dl>

          <h3>The basics</h3>
          <dl className="readout readout-grid">
            {BASIC_FIELDS.map((f) => (
              <div key={f.key}>
                <dt>{f.label}</dt>
                <dd>{displayValue(p, f) ?? nothingYet}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : (
        <form method="post" action="/api/house/save" className="card stack">
          <h2>The whole house</h2>
          {PROSE_FIELDS.map((f) => (
            <div className="field" key={f.key}>
              <label htmlFor={f.key}>{f.label}</label>
              {f.hint && <p className="hint">{f.hint}</p>}
              <textarea
                id={f.key}
                name={f.key}
                rows={f.rows}
                defaultValue={v(f.key)}
              />
            </div>
          ))}

          <fieldset>
            <legend>The basics (all optional)</legend>
            <div className="grid">
              {BASIC_FIELDS.map((f) => (
                <div className="field" key={f.key}>
                  <label htmlFor={f.key}>{f.label}</label>
                  {f.kind === "select" ? (
                    <select id={f.key} name={f.key} defaultValue={v(f.key)}>
                      {f.options!.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      id={f.key}
                      name={f.key}
                      type={f.kind}
                      min={f.min}
                      max={f.max}
                      defaultValue={v(f.key)}
                    />
                  )}
                </div>
              ))}
            </div>
          </fieldset>

          <button className="btn btn-primary" type="submit">
            Save the house details
          </button>
        </form>
      )}

      <section>
        <h2>Rooms and areas</h2>
        {readOnly ? (
          <p className="muted">
            The parts of the house they keep separately. {fileSize(usedBytes)} of
            their {fileSize(quota)} allowance used.
          </p>
        ) : (
          <p className="muted">
            Break the house into the parts you think about separately —{" "}
            <em>Upstairs</em>, <em>Downstairs bathroom</em>, <em>Garage</em>. Each
            one keeps its own notes and its own photos. You have used{" "}
            {fileSize(usedBytes)} of your {fileSize(quota)} allowance.
          </p>
        )}

        {sections.length === 0 && (
          <div className="card empty">
            <p>
              {readOnly
                ? "No rooms or areas yet."
                : "No rooms or areas yet. Add the first one below — most people start with the room that has the problem."}
            </p>
          </div>
        )}

        <div className="stack">
          {sections.map((s) => {
            const items = media.filter((m) => m.section_id === s.id);
            return (
              <Fold key={s.id} id={`area-${s.id}`} level={3} title={s.name} count={items.length ? `${items.length} ${items.length === 1 ? "photo or video" : "photos and videos"}` : null} open={openId === s.id}>
                {readOnly ? (
                  <div className="stack">
                    <dl className="readout">
                      <div>
                        <dt>What we should know</dt>
                        <dd>
                          {s.notes && s.notes.trim() ? (
                            <span className="prose-value">{s.notes}</span>
                          ) : (
                            nothingYet
                          )}
                        </dd>
                      </div>
                    </dl>
                  </div>
                ) : (
                  <form method="post" action="/api/house/sections" className="stack">
                    <input type="hidden" name="action" value="update" />
                    <input type="hidden" name="section_id" value={s.id} />
                    <div className="field">
                      <label htmlFor={`name-${s.id}`}>Name</label>
                      <input
                        id={`name-${s.id}`}
                        name="name"
                        type="text"
                        defaultValue={s.name}
                        required
                      />
                    </div>
                    <div className="field">
                      <label htmlFor={`notes-${s.id}`}>What we should know</label>
                      <p className="hint">
                        What is wrong, what has been done, anything that matters.
                      </p>
                      <textarea
                        id={`notes-${s.id}`}
                        name="notes"
                        rows={4}
                        defaultValue={s.notes ?? ""}
                      />
                    </div>
                    <div className="btn-row">
                      <button className="btn btn-primary" type="submit">
                        Save {s.name}
                      </button>
                    </div>
                  </form>
                )}

                <div>
                  <h3>Photos and video in {s.name}</h3>
                  <SectionMedia
                    items={items}
                    sections={sections}
                    currentSectionId={s.id}
                    readOnly={readOnly}
                  />
                  {!readOnly && (
                    <MediaUploader
                      propertyId={propertyId}
                      sectionId={s.id}
                      maxSeconds={maxSeconds}
                      label={`Add to ${s.name}`}
                    />
                  )}
                </div>

                {!readOnly && (
                  <form method="post" action="/api/house/sections">
                    <input type="hidden" name="action" value="delete" />
                    <input type="hidden" name="section_id" value={s.id} />
                    <button className="btn btn-secondary" type="submit">
                      Remove {s.name}
                    </button>
                    <p className="muted" style={{ marginTop: "0.4rem", marginBottom: 0 }}>
                      Photos in this area are kept — they become unsorted.
                    </p>
                  </form>
                )}
              </Fold>
            );
          })}
        </div>

        {!readOnly && (
          <div className="card stack">
            <h3>Add a room or area</h3>
            <form method="post" action="/api/house/sections" className="stack">
              <input type="hidden" name="action" value="create" />
              <div className="field">
                <label htmlFor="new-section">Name</label>
                <p className="hint">For example: Upstairs, Downstairs bathroom, Garage.</p>
                <input id="new-section" name="name" type="text" required />
              </div>
              <div className="field">
                <label htmlFor="new-section-notes">What we should know (optional)</label>
                <textarea id="new-section-notes" name="notes" rows={3} />
              </div>
              <button className="btn btn-primary" type="submit">
                Add this area
              </button>
            </form>
          </div>
        )}
      </section>

      <section>
        <h2>Unsorted photos and video</h2>
        {unsorted.length === 0 ? (
          <div className="card empty">
            <p>
              {media.length
                ? "Everything is filed under a room or area."
                : "Nothing uploaded yet."}
            </p>
          </div>
        ) : (
          <div className="card">
            <p className="muted">
              {readOnly
                ? "Not filed under a room."
                : "Not filed under a room yet. Use the Move control to put each one where it belongs."}
            </p>
            <SectionMedia
              items={unsorted}
              sections={sections}
              currentSectionId={null}
              readOnly={readOnly}
            />
          </div>
        )}
        {!readOnly && (
          <div className="card" style={{ marginTop: "1rem" }}>
            <h3>Add without choosing a room</h3>
            <MediaUploader
              propertyId={propertyId}
              sectionId={null}
              maxSeconds={maxSeconds}
              label="Add photos or videos"
            />
          </div>
        )}
      </section>
    </>
  );
}

"use client";

import { useState, type ReactNode } from "react";

export type LineType = { key: string; label: string; rate: number | null };
export type LineInit = { type: string; desc: string; hours: number | null; subtotal: number | null; fixed: boolean; ref?: string };

type Row = { id: number; type: string; desc: string; hours: string; subtotal: string; manual: boolean; ref?: string };

const money = (n: number) => {
  const v = Math.round(n * 100) / 100;
  return Number.isInteger(v) ? `€${v}` : `€${v.toFixed(2)}`;
};

/**
 * A2-02, A2-13, A2-16, A2-17: the proposal's line items, built up one line at
 * a time. An hourly type fills its subtotal from this client's rate × hours;
 * typing a different subtotal makes the line a fixed price. Quote-only types
 * take a typed subtotal. The total (lines + call-out + estimated materials)
 * sits just above the send buttons, which come in as `footer`.
 *
 * The form still posts plain fields (line_type_i, line_desc_i, line_mode_i,
 * line_hours_i, line_quote_i, line_count, materials_estimate), so the server
 * re-checks and re-prices everything itself; this is only the editor.
 */
export default function ProposalLines({
  types,
  initial,
  callout,
  materialsEstimate,
  showMoney,
  credit = null,
  children,
  footer,
  hideMaterials = false,
  totalLabel = "Total estimate",
  idPrefix = "",
  actual = false,
}: {
  types: LineType[];
  initial: LineInit[];
  /** The call-out this proposal will carry: amount and why (waived, member, fee). */
  callout: { amount: number; label: string };
  materialsEstimate: number | null;
  showMoney: boolean;
  /** A2-19: credit the client has and wants to use; shown as an estimated line. */
  credit?: number | null;
  /** Fields between the lines and the total (note, deadline, assignees). */
  children?: ReactNode;
  footer: ReactNode;
  /** A2-23: extra work proposed with more visits carries no materials estimate. */
  hideMaterials?: boolean;
  totalLabel?: string;
  /** Prefix for element ids only (names unchanged), when two editors share a page. */
  idPrefix?: string;
  /** A2-27: the lines on the bill at office review: hours are actual hours, not an estimate. */
  actual?: boolean;
}) {
  const rateOf = (key: string) => types.find((t) => t.key === key)?.rate ?? null;
  const auto = (type: string, hours: string) => {
    const r = rateOf(type);
    const h = Number(hours);
    return r !== null && hours !== "" && h > 0 ? String(Math.round(r * h * 100) / 100) : "";
  };
  const [rows, setRows] = useState<Row[]>(() => {
    const src = initial.length ? initial : [{ type: "", desc: "", hours: null, subtotal: null, fixed: false }];
    return src.map((l, i) => ({
      id: i,
      type: l.type,
      desc: l.desc,
      hours: l.hours === null ? "" : String(l.hours),
      subtotal: l.subtotal === null ? (l.hours !== null ? auto(l.type, String(l.hours)) : "") : String(l.subtotal),
      manual: l.fixed,
      ref: l.ref,
    }));
  });
  const [nextId, setNextId] = useState(rows.length);
  const [matOn, setMatOn] = useState(materialsEstimate !== null);
  const [mat, setMat] = useState(materialsEstimate === null ? "" : String(materialsEstimate));

  const update = (id: number, patch: Partial<Row>) =>
    setRows((rs) =>
      rs.map((r) => {
        if (r.id !== id) return r;
        const n = { ...r, ...patch };
        // Re-derive the subtotal from rate × hours unless it was typed over.
        if (!n.manual && ("type" in patch || "hours" in patch)) n.subtotal = auto(n.type, n.hours);
        return n;
      }),
    );

  const linesTotal = rows.reduce((s, r) => s + (r.type && Number(r.subtotal) > 0 ? Number(r.subtotal) : 0), 0);
  const matTotal = matOn && Number(mat) > 0 ? Number(mat) : 0;
  const total = linesTotal + callout.amount + matTotal;

  return (
    <>
      <div className="stack" style={{ gap: "0.75rem" }}>
        {rows.map((r, i) => {
          const rate = rateOf(r.type);
          const hourly = rate !== null && !r.manual;
          const fixed = !!r.type && !hourly;
          return (
            <div className="line-row" key={r.id} role="group" aria-label={types.find((t) => t.key === r.type)?.label ?? `Type of work ${i + 1}`}>
              <div className="field line-type">
                <label htmlFor={`${idPrefix}line_type_${i}`}>{types.find((t) => t.key === r.type)?.label ?? `Type of work ${i + 1}`}</label>
                <select id={`${idPrefix}line_type_${i}`} name={`line_type_${i}`} value={r.type} onChange={(e) => update(r.id, { type: e.target.value })}>
                  <option value="">Choose a type</option>
                  {types.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.label}
                      {showMoney ? (t.rate === null ? " (quote)" : ` (${money(t.rate)} an hour)`) : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field line-desc">
                <label htmlFor={`${idPrefix}line_desc_${i}`}>Description</label>
                <input id={`${idPrefix}line_desc_${i}`} name={`line_desc_${i}`} type="text" value={r.desc} onChange={(e) => update(r.id, { desc: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor={`${idPrefix}line_hours_${i}`}>Hours</label>
                <input
                  id={`${idPrefix}line_hours_${i}`}
                  name={`line_hours_${i}`}
                  type="number"
                  min={0.25}
                  step={0.25}
                  inputMode="decimal"
                  value={r.hours}
                  disabled={rate === null && !!r.type}
                  onChange={(e) => update(r.id, { hours: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor={`${idPrefix}line_quote_${i}`}>Subtotal €</label>
                <input
                  id={`${idPrefix}line_quote_${i}`}
                  name={`line_quote_${i}`}
                  type="number"
                  min={0}
                  step={0.01}
                  inputMode="decimal"
                  value={r.subtotal}
                  onChange={(e) => {
                    const v = e.target.value;
                    // Typing over the rate × hours figure makes it a fixed price;
                    // clearing it goes back to hourly (and refills rate × hours).
                    setRows((rs) =>
                      rs.map((x) =>
                        x.id !== r.id
                          ? x
                          : v === ""
                            ? { ...x, subtotal: auto(x.type, x.hours), manual: false }
                            : { ...x, subtotal: v, manual: v !== auto(x.type, x.hours) },
                      ),
                    );
                  }}
                />
              </div>
              <input type="hidden" name={`line_mode_${i}`} value={fixed ? "quote" : "hours"} />
              {r.ref && <input type="hidden" name={`line_ref_${i}`} value={r.ref} />}
              <p className="hint muted line-basis">
                {!r.type
                  ? ""
                  : hourly
                    ? r.hours
                      ? actual
                        ? `${r.hours} h × ${money(rate!)}`
                        : `Hourly estimate: ${r.hours} h × ${money(rate!)}, billed on actual time`
                      : actual
                        ? "Hourly: enter the hours worked"
                        : "Hourly: enter the estimated hours"
                    : rate !== null
                      ? <>Fixed price. <button type="button" className="linklike" onClick={() => update(r.id, { manual: false, subtotal: auto(r.type, r.hours) })}>Back to hourly</button></>
                      : "Fixed price"}
                {rows.length > 1 && (
                  <>
                    {r.type ? " · " : ""}
                    <button type="button" className="linklike" onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}>
                      Remove line {i + 1}
                    </button>
                  </>
                )}
              </p>
            </div>
          );
        })}
      </div>
      <input type="hidden" name="line_count" value={rows.length} />
      <div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            setRows((rs) => [...rs, { id: nextId, type: "", desc: "", hours: "", subtotal: "", manual: false }]);
            setNextId((n) => n + 1);
          }}
        >
          + Add a line
        </button>
      </div>

      {!hideMaterials && <div className="stack" style={{ gap: "0.5rem", marginTop: "1rem" }}>
        <label className="checkbox" style={{ marginBottom: 0 }}>
          <input type="checkbox" checked={matOn} onChange={(e) => setMatOn(e.target.checked)} />
          <span>Include estimated materials</span>
        </label>
        {matOn && (
          <div className="field">
            <label htmlFor={`${idPrefix}materials_estimate`}>Estimated materials €</label>
            <p className="hint">Shown to the client as an estimate. The bill uses the materials actually logged on the job.</p>
            <input id={`${idPrefix}materials_estimate`} name="materials_estimate" type="number" min={0} step={0.01} inputMode="decimal" value={mat} onChange={(e) => setMat(e.target.value)} style={{ width: "10rem" }} />
          </div>
        )}
      </div>}

      {children}

      {showMoney && (
        <div className="proposal-total" aria-live="polite">
          {rows.filter((r) => r.type && Number(r.subtotal) > 0).map((r) => (
            <div key={r.id}>
              {types.find((t) => t.key === r.type)?.label ?? r.type}{r.desc ? `: ${r.desc}` : ""} <span>{money(Number(r.subtotal))}</span>
            </div>
          ))}
          {callout.label && <div>{callout.label} <span>{money(callout.amount)}</span></div>}
          {matOn && <div>Estimated materials <span>{money(matTotal)}</span></div>}
          {credit !== null && credit > 0 && (
            <div>
              Solvo Plus credit (estimated) <span>−{money(Math.min(credit, total))}</span>
            </div>
          )}
          <div className="proposal-total-sum">
            {credit !== null && credit > 0 ? "Estimated to pay" : totalLabel} <span>{money(Math.max(0, total - (credit ?? 0)))}</span>
          </div>
          {credit !== null && credit > 0 && credit > total && (
            <div className="muted">{money(credit - total)} of credit left over. The credit used is worked out when the bill is released.</div>
          )}
        </div>
      )}
      {footer}
    </>
  );
}

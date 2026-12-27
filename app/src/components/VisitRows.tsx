"use client";

import { useState } from "react";
import { lengthText } from "@/lib/format";

export type VisitInit = { date: string; time: string; len: number };
type Row = VisitInit & { id: number };

/**
 * A2-22, A2-23: a list of visits, each a date, a start time and a length,
 * with "Add a visit" and "Remove". With `first`, the first row posts as the
 * proposal's own date, time and duration fields and cannot be removed; every
 * other row posts as visit_date_N, visit_time_N, visit_len_N (+ visit_count),
 * which the server re-checks. Only the editor: nothing is decided here.
 */
export default function VisitRows({
  first,
  initial,
  startNumber = 1,
  slot = 60,
  addLabel = "+ Add a visit",
  minRows = 0,
}: {
  /** A2-22: the proposal's first visit (fields date, time, duration). */
  first?: VisitInit;
  initial: VisitInit[];
  /** The number shown on the first row (A2-23 continues after the agreed visits). */
  startNumber?: number;
  slot?: number;
  addLabel?: string;
  /** A2-23: at least this many extra rows. */
  minRows?: number;
}) {
  const [nextId, setNextId] = useState(initial.length + 1);
  const [head, setHead] = useState<VisitInit | undefined>(first);
  const [rows, setRows] = useState<Row[]>(
    (initial.length || !minRows ? initial : [{ date: "", time: "09:00", len: slot }]).map((r, i) => ({ ...r, id: i })),
  );
  const add = () => {
    const last = rows[rows.length - 1] ?? head;
    let date = "";
    if (last?.date) {
      const dt = new Date(`${last.date}T12:00:00Z`);
      dt.setUTCDate(dt.getUTCDate() + 1);
      date = dt.toISOString().slice(0, 10);
    }
    setRows([...rows, { id: nextId, date, time: last?.time || "09:00", len: last?.len || slot }]);
    setNextId(nextId + 1);
  };
  const set = (id: number, k: keyof VisitInit, v: string) =>
    setRows(rows.map((r) => (r.id === id ? { ...r, [k]: k === "len" ? Number(v) || 0 : v } : r)));
  const all = [...(head ? [head] : []), ...rows];
  const total = all.reduce((m, r) => m + (r.len || 0), 0);

  const fields = (n: number, r: VisitInit, names: [string, string, string], onChange: (k: keyof VisitInit, v: string) => void, remove?: () => void) => (
    <div className="visit-row">
      <strong className="visit-label">Visit {n}</strong>
      <div className="field">
        <label htmlFor={`${names[0]}-f`}>Date</label>
        <input id={`${names[0]}-f`} name={names[0]} type="date" required value={r.date} onChange={(e) => onChange("date", e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor={`${names[1]}-f`}>Start</label>
        <input id={`${names[1]}-f`} name={names[1]} type="time" required step={900} value={r.time} onChange={(e) => onChange("time", e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor={`${names[2]}-f`}>Length (minutes)</label>
        <input id={`${names[2]}-f`} name={names[2]} type="number" min={15} step={15} required value={r.len || ""} onChange={(e) => onChange("len", e.target.value)} style={{ width: "9rem" }} />
      </div>
      {remove && (
        <button type="button" className="btn btn-secondary" onClick={remove}>
          Remove
        </button>
      )}
    </div>
  );

  return (
    <div className="visit-rows">
      {head && fields(startNumber, head, ["date", "time", "duration"], (k, v) => setHead({ ...head, [k]: k === "len" ? Number(v) || 0 : v }))}
      {rows.map((r, i) =>
        <div key={r.id}>
          {fields(startNumber + (head ? 1 : 0) + i, r, [`visit_date_${i}`, `visit_time_${i}`, `visit_len_${i}`], (k, v) => set(r.id, k, v),
            rows.length > minRows ? () => setRows(rows.filter((x) => x.id !== r.id)) : undefined)}
        </div>,
      )}
      <input type="hidden" name="visit_count" value={rows.length} />
      <div className="btn-row" style={{ marginTop: "0.75rem", alignItems: "center" }}>
        <button type="button" className="btn btn-secondary" onClick={add}>
          {addLabel}
        </button>
        {all.length > 1 && (
          <span className="muted">
            {all.length} visits · {lengthText(total)} in total · one call-out
          </span>
        )}
      </div>
    </div>
  );
}

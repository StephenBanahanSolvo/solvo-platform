"use client";

import { useEffect, useState } from "react";

/** One coloured stretch of a day, in minutes from midnight (Lisbon). */
export type GridArea = {
  from: number;
  to: number;
  kind: "free" | "busy" | "job";
  /** Selectable start (client booking): renders a radio named `start`. */
  unix?: number;
  label?: string;
  sub?: string;
  href?: string;
  /** Status colour class for job blocks. */
  cls?: string;
};
export type GridDay = { date: string; label: string; short: string; areas: GridArea[]; /** All-day items, shown under the day heading. */ notes?: string[] };

const PX_PER_HOUR = 48;

/**
 * C17-02, A5-01: a calendar grid like Google or Apple Calendar — hours down
 * the left, days across the top, a week at a time on a computer and 3 days on
 * a phone. Grey is unavailable; light blue is free. Every day stays in the
 * page (columns outside the window are hidden), so a chosen start is always
 * submitted with the form.
 */
export default function WeekGrid({
  days,
  startHour,
  endHour,
  selected,
  initialIndex = 0,
  emptyNote,
}: {
  days: GridDay[];
  startHour: number;
  endHour: number;
  selected?: number | null;
  initialIndex?: number;
  emptyNote?: string;
}) {
  const [narrow, setNarrow] = useState(false);
  const [offset, setOffset] = useState(initialIndex);
  const [chosen, setChosen] = useState<number | null>(selected ?? null);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 700px)");
    const on = () => setNarrow(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const per = narrow ? 3 : 7;
  const first = Math.max(0, Math.min(offset, Math.max(0, days.length - per)));
  const shown = days.slice(first, first + per);
  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i);
  const height = (endHour - startHour) * PX_PER_HOUR;
  const y = (min: number) => ((min - startHour * 60) / 60) * PX_PER_HOUR;
  const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

  return (
    <div className="wgrid">
      <div className="wgrid-nav">
        <button type="button" className="btn btn-secondary" onClick={() => setOffset(Math.max(0, first - per))} disabled={first === 0} aria-label="Earlier days">
          ‹
        </button>
        <strong>
          {shown.length ? `${shown[0].label}${shown.length > 1 ? ` – ${shown[shown.length - 1].label}` : ""}` : ""}
        </strong>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => setOffset(Math.min(days.length - per, first + per))}
          disabled={first + per >= days.length}
          aria-label="Later days"
        >
          ›
        </button>
      </div>
      {emptyNote && <p className="muted">{emptyNote}</p>}
      <div className="wgrid-body" style={{ gridTemplateColumns: `3.2rem repeat(${shown.length || 1}, minmax(0, 1fr))` }}>
        <div className="wgrid-head" />
        {days.map((d, i) =>
          i >= first && i < first + per ? (
            <div key={d.date} className="wgrid-head">
              {d.short}
              {d.notes?.map((n, k) => (
                <span key={k} className="wgrid-note" title={n}>
                  {n}
                </span>
              ))}
            </div>
          ) : null,
        )}
        <div className="wgrid-times" style={{ height }}>
          {hours.map((h) => (
            <span key={h} style={{ top: y(h * 60) }}>
              {String(h).padStart(2, "0")}:00
            </span>
          ))}
        </div>
        {days.map((d, i) => {
          const visible = i >= first && i < first + per;
          return (
            <div key={d.date} className="wgrid-day" style={{ height, display: visible ? undefined : "none" }} role="group" aria-label={d.label}>
              {hours.map((h) => (
                <div key={h} className="wgrid-line" style={{ top: y(h * 60) }} />
              ))}
              {d.areas.map((a, k) => {
                const top = Math.max(0, y(a.from));
                const h = Math.max(20, Math.min(height, y(a.to)) - top);
                const style = { top, height: h };
                const title = `${hhmm(a.from)}–${hhmm(a.to)}${a.label ? ` ${a.label}` : ""}`;
                if (a.unix !== undefined) {
                  const on = chosen === a.unix;
                  return (
                    <label key={k} className={`wgrid-area wgrid-free wgrid-pick${on ? " wgrid-on" : ""}`} style={style} title={title}>
                      <input
                        type="radio"
                        name="start"
                        value={a.unix}
                        defaultChecked={selected === a.unix}
                        onChange={() => setChosen(a.unix!)}
                        className="visually-hidden"
                      />
                      <span>{on ? `✓ ${hhmm(a.from)}` : hhmm(a.from)}</span>
                    </label>
                  );
                }
                const inner = (
                  <>
                    {a.label && <strong>{a.label}</strong>}
                    {a.sub && <span>{a.sub}</span>}
                  </>
                );
                const cls = `wgrid-area wgrid-${a.kind}${a.cls ? ` ${a.cls}` : ""}${h < 34 ? " wgrid-compact" : ""}`;
                return a.href ? (
                  <a key={k} href={a.href} className={cls} style={style} title={title}>
                    {inner}
                  </a>
                ) : (
                  <div key={k} className={cls} style={style} title={title}>
                    {inner}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

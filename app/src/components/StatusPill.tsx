/**
 * Status is never colour alone: every pill carries the word and a shape glyph,
 * because 8% of men are red-green colourblind and a colour-only cue is not a
 * status at all.
 *
 * `client` shows the "Client sees" wording from the status table (C8-01);
 * admin screens keep the short names (A3-09).
 */
/**
 * J-08 (v0.23): the stored statuses keep their names, but are shown as
 * Invoiced (stored "Completed": released, awaiting payment) and Completed
 * (stored "Paid"), for staff and clients alike.
 */
const MAP: Record<string, { cls: string; glyph: string; client?: string; label?: string }> = {
  Draft: { cls: "pill-completed", glyph: "✎" },
  Requested: { cls: "pill-requested", glyph: "▲" },
  Proposed: { cls: "pill-requested", glyph: "!", client: "Needs your approval" },
  Confirmed: { cls: "pill-confirmed", glyph: "✓" },
  "In progress": { cls: "pill-progress", glyph: "●" },
  "Under review": { cls: "pill-progress", glyph: "◐", client: "Work complete, creating report" },
  Completed: { cls: "pill-requested", glyph: "€", label: "Invoiced", client: "Invoiced, awaiting payment" },
  Paid: { cls: "pill-confirmed", glyph: "✓", label: "Completed", client: "Completed" },
  Cancelled: { cls: "pill-cancelled", glyph: "✕" },
};

/** The wording a client sees for a status (C8-01). */
export function clientStatus(status: string): string {
  return MAP[status]?.client ?? MAP[status]?.label ?? status;
}

/** The name staff see for a stored status (J-08). */
export function statusLabel(status: string): string {
  return MAP[status]?.label ?? status;
}

export default function StatusPill({ status, client = false }: { status: string; client?: boolean }) {
  const m = MAP[status] ?? { cls: "pill-completed", glyph: "–" };
  return (
    <span className={`pill ${m.cls}`}>
      <span aria-hidden="true">{m.glyph}</span>
      {client ? clientStatus(status) : statusLabel(status)}
    </span>
  );
}

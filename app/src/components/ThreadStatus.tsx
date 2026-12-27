/** Colour + word + shape, same rule as job statuses. */
const MAP: Record<string, { cls: string; glyph: string }> = {
  Open: { cls: "pill-requested", glyph: "○" },
  "In progress": { cls: "pill-progress", glyph: "●" },
  Proposed: { cls: "pill-proposed", glyph: "◆" },
  Accepted: { cls: "pill-confirmed", glyph: "✓" },
  Declined: { cls: "pill-cancelled", glyph: "✕" },
  Done: { cls: "pill-confirmed", glyph: "✓" },
};

export default function ThreadStatus({ status }: { status: string }) {
  const m = MAP[status] ?? { cls: "pill-completed", glyph: "–" };
  return (
    <span className={`pill ${m.cls}`}>
      <span aria-hidden="true">{m.glyph}</span>
      {status}
    </span>
  );
}

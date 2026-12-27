/**
 * A visual key for the week grid: each entry shows the same swatch the grid draws.
 * On a phone only the entries with a `short` label show, with that label, so the
 * key stays one or two lines and needs no extra scrolling.
 */
export type KeyItem = { cls: string; label: string; short?: string };

export const OFFICE_KEY: KeyItem[] = [
  { cls: "wgrid-free", label: "Available time", short: "Available" },
  { cls: "wgrid-busy", label: "Blocked time", short: "Unavailable" },
  { cls: "wgrid-job st-requested", label: "Requested, waiting for your proposal", short: "Requested" },
  { cls: "wgrid-job st-proposed cal-tentative", label: "Proposed, held until the client answers", short: "Proposed" },
  { cls: "wgrid-job st-confirmed", label: "Scheduled", short: "Scheduled" },
  { cls: "wgrid-job st-progress", label: "In progress" },
  { cls: "wgrid-job st-review", label: "Under review" },
  { cls: "wgrid-job st-done", label: "Invoiced or paid" },
];

export const CLIENT_KEY: KeyItem[] = [
  { cls: "wgrid-free", label: "Available: tap to choose", short: "Available" },
  { cls: "wgrid-unavail", label: "Not available", short: "Not available" },
];

export default function CalendarKey({ items }: { items: KeyItem[] }) {
  return (
    <ul className="cal-key" aria-label="Calendar key">
      {items.map((i) => (
        <li key={i.label} className={i.short ? undefined : "cal-key-wide"}>
          <span className={`cal-key-swatch ${i.cls}`} aria-hidden="true" />
          {i.short && i.short !== i.label ? (
            <>
              <span className="cal-key-long">{i.label}</span>
              <span className="cal-key-short">{i.short}</span>
            </>
          ) : (
            i.label
          )}
        </li>
      ))}
    </ul>
  );
}

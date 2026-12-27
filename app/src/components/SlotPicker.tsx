import { ymdDayDate } from "@/lib/dates";
import CalendarKey, { CLIENT_KEY } from "./CalendarKey";
import WeekGrid, { type GridDay } from "@/components/WeekGrid";
import { lisbonDate, lisbonTime, slotsForRange } from "@/lib/availability";
import { nextDate } from "@/lib/blocked";
import { db, setting } from "@/lib/db";

const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

function dayLabels(date: string): { label: string; short: string } {
  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return {
    label: ymdDayDate(date),
    short: ymdDayDate(date),
  };
}

export const ESTIMATES: { value: string; label: string }[] = [
  { value: "60", label: "About 1 hour" },
  { value: "120", label: "About 2 hours" },
  { value: "180", label: "About 3 hours" },
  { value: "240", label: "Half a day" },
  { value: "480", label: "A full day" },
  { value: "", label: "Not sure" },
];

/**
 * C17-02, C17-03: the client taps a free start on a week grid (blue is free,
 * grey is not), then says roughly how long it will take. The guide never
 * limits the booking: a start is enough. `selected` keeps a saved choice when
 * a draft is reopened, if that time is still free.
 */
export default async function SlotPicker({ selected, estimate, days = 28 }: { selected?: number | null; estimate?: number | null; days?: number }) {
  const [list, slotMinutes, rulesRes] = await Promise.all([
    slotsForRange(days),
    setting<number>("slot_minutes", 60),
    (await db()).prepare("SELECT start_time, end_time FROM availability_rules WHERE active = 1").all<{ start_time: string; end_time: string }>(),
  ]);
  const rules = rulesRes.results ?? [];
  const startHour = rules.length ? Math.floor(Math.min(...rules.map((r) => minutesOf(r.start_time))) / 60) : 8;
  const endHour = rules.length ? Math.ceil(Math.max(...rules.map((r) => minutesOf(r.end_time))) / 60) : 18;

  const free = new Map(list.map((d) => [d.date, d.slots]));
  const gridDays: GridDay[] = [];
  for (let i = 0, dt = lisbonDate(Math.floor(Date.now() / 1000)); i < days; i++, dt = nextDate(dt)) {
    gridDays.push({
      date: dt,
      ...dayLabels(dt),
      areas: (free.get(dt) ?? []).map((s) => {
        const from = minutesOf(lisbonTime(s.startUnix));
        return { from, to: from + slotMinutes, kind: "free" as const, unix: s.startUnix };
      }),
    });
  }
  const selectedStillFree = !!selected && list.some((d) => d.slots.some((s) => s.startUnix === selected));
  const selIndex = selectedStillFree ? gridDays.findIndex((g) => g.date === lisbonDate(selected!)) : -1;

  return (
    <fieldset>
      <legend>Preferred day and start time</legend>
      <p className="hint muted">
        Tap a blue time to choose when the work could start (Lisbon time). Grey times are not available. Solvo confirms the
        final time.
      </p>
      <CalendarKey items={CLIENT_KEY} />
      {selected && !selectedStillFree && <p className="msg msg-info">The time you chose earlier is no longer free. Please pick another.</p>}
      {!list.length ? (
        <div className="msg msg-info" role="status">
          There are no free times in the next four weeks. Save this draft and send us an enquiry, and we will arrange something
          directly.
        </div>
      ) : (
        <WeekGrid days={gridDays} startHour={startHour} endHour={endHour} selected={selectedStillFree ? selected : null} initialIndex={Math.max(0, selIndex)} />
      )}
      <div className="field" style={{ marginTop: "1rem" }}>
        <label htmlFor="estimate">Roughly how long do you think it will take?</label>
        <p className="hint">A guide for Solvo only. It is fine if it runs past the free time shown.</p>
        <select id="estimate" name="estimate" defaultValue={estimate ? String(estimate) : ""}>
          {ESTIMATES.map((e) => (
            <option key={e.value} value={e.value}>
              {e.label}
            </option>
          ))}
        </select>
      </div>
    </fieldset>
  );
}

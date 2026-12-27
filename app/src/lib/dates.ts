/**
 * X-22: every date the app shows reads DD/MM/YYYY and every time HH:MM on the
 * 24-hour clock, in Lisbon time. All display formatting goes through here.
 * (Machine formats, such as ISO dates in forms and calendar files, are not display.)
 */
const TZ = "Europe/Lisbon";
const cache = new Map<string, Intl.DateTimeFormat>();
function f(key: string, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  let x = cache.get(key);
  if (!x) cache.set(key, (x = new Intl.DateTimeFormat("en-GB", opts)));
  return x;
}
const d = (unix: number) => new Date(unix * 1000);

/** "14/12/2026" */
export function dmy(unix: number, timeZone = TZ): string {
  const p = Object.fromEntries(
    f(`dmy${timeZone}`, { day: "2-digit", month: "2-digit", year: "numeric", timeZone }).formatToParts(d(unix)).map((x) => [x.type, x.value]),
  );
  return `${p.day}/${p.month}/${p.year}`;
}
/** "14/12" — only where a narrow calendar column cannot fit the year. */
export function dm(unix: number, timeZone = TZ): string {
  return dmy(unix, timeZone).slice(0, 5);
}
/** "13:05" */
export function hm(unix: number, timeZone = TZ): string {
  const p = Object.fromEntries(
    f(`hm${timeZone}`, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone }).formatToParts(d(unix)).map((x) => [x.type, x.value]),
  );
  return `${p.hour}:${p.minute}`;
}
/** "Mon" or "Monday" */
export function weekday(unix: number, long = false, timeZone = TZ): string {
  return f(`wd${long}${timeZone}`, { weekday: long ? "long" : "short", timeZone }).format(d(unix));
}
/** "Monday 14/12/2026" (or "Mon 14/12/2026") */
export function dayDate(unix: number, long = true, timeZone = TZ): string {
  return `${weekday(unix, long, timeZone)} ${dmy(unix, timeZone)}`;
}
/** "Monday 14/12/2026, 13:05" (or short weekday) */
export function dayDateTime(unix: number, long = true, timeZone = TZ): string {
  return `${dayDate(unix, long, timeZone)}, ${hm(unix, timeZone)}`;
}
/** "14/12/2026 13:05" */
export function dmyHm(unix: number, timeZone = TZ): string {
  return `${dmy(unix, timeZone)} ${hm(unix, timeZone)}`;
}
/** A calendar date string "2026-12-14" as "14/12/2026" (no time zone shift). */
export function ymdToDmy(ymd: string): string {
  const [y, m, dd] = ymd.split("-");
  return `${dd}/${m}/${y}`;
}
/** A calendar date string "2026-12-14" as "Mon 14/12/2026". */
export function ymdDayDate(ymd: string, long = false): string {
  return `${f(`wdu${long}`, { weekday: long ? "long" : "short", timeZone: "UTC" }).format(new Date(`${ymd}T12:00:00Z`))} ${ymdToDmy(ymd)}`;
}

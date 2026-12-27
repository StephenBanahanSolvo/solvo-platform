/**
 * A5-08: Steve's busy time from his Google Calendar, read through the
 * calendar's private iCal address (Worker secret GOOGLE_CALENDAR_ICS_URL).
 * One-way: nothing is written to Google. No framework imports, so the Cron
 * handler in src/worker.ts can run it as well as the "Sync now" route.
 *
 * Handles what Google's feed contains: all-day and timed events, TZID times,
 * UTC times, DURATION, free ("transparent") and cancelled events, and
 * recurring events (RRULE with EXDATE and RECURRENCE-ID overrides).
 */

export type Busy = { start: number; end: number; allDay: boolean; summary: string | null };

const BUSINESS_TZ = "Europe/Lisbon";
const DAY = 86400;

// ---------------------------------------------------------------- time zones

const offsetCache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string): Intl.DateTimeFormat {
  let f = offsetCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    offsetCache.set(tz, f);
  }
  return f;
}
/** Seconds the zone is ahead of UTC at this instant. */
function offsetAt(unix: number, tz: string): number {
  let f: Intl.DateTimeFormat;
  try {
    f = fmt(tz);
  } catch {
    f = fmt(BUSINESS_TZ);
  }
  const p = Object.fromEntries(f.formatToParts(new Date(unix * 1000)).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) / 1000;
  return asUtc - unix;
}
/** A wall-clock time in a zone, as unix seconds. */
export function zonedToUnix(y: number, mo: number, d: number, h: number, mi: number, s: number, tz: string): number {
  const naive = Date.UTC(y, mo - 1, d, h, mi, s) / 1000;
  let t = naive - offsetAt(naive, tz);
  t = naive - offsetAt(t, tz);
  return t;
}

// ---------------------------------------------------------------- parsing

type Prop = { name: string; params: Record<string, string>; value: string };
type DT = { y: number; mo: number; d: number; h: number; mi: number; s: number; allDay: boolean; utc: boolean; tz: string };
type VEvent = {
  uid: string;
  start: DT;
  end: DT | null;
  durationSec: number | null;
  rrule: Record<string, string> | null;
  exdates: number[];
  recurrenceId: number | null;
  transparent: boolean;
  cancelled: boolean;
  summary: string | null;
};

function unfold(text: string): string[] {
  return text.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "").split("\n");
}

function parseLine(line: string): Prop | null {
  const colon = line.search(/:(?=(?:[^"]*"[^"]*")*[^"]*$)/);
  if (colon < 0) return null;
  const head = line.slice(0, colon);
  const value = line.slice(colon + 1);
  const [name, ...ps] = head.split(";");
  const params: Record<string, string> = {};
  for (const p of ps) {
    const i = p.indexOf("=");
    if (i > 0) params[p.slice(0, i).toUpperCase()] = p.slice(i + 1).replace(/^"|"$/g, "");
  }
  return { name: name.toUpperCase(), params, value };
}

function parseDT(value: string, params: Record<string, string>): DT | null {
  const m = value.trim().match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/);
  if (!m) return null;
  const allDay = params.VALUE === "DATE" || !m[4];
  return { y: +m[1], mo: +m[2], d: +m[3], h: +(m[4] ?? 0), mi: +(m[5] ?? 0), s: +(m[6] ?? 0), allDay, utc: !!m[7], tz: params.TZID || BUSINESS_TZ };
}

function toUnix(dt: DT): number {
  if (dt.allDay) return zonedToUnix(dt.y, dt.mo, dt.d, 0, 0, 0, BUSINESS_TZ);
  if (dt.utc) return Date.UTC(dt.y, dt.mo - 1, dt.d, dt.h, dt.mi, dt.s) / 1000;
  return zonedToUnix(dt.y, dt.mo, dt.d, dt.h, dt.mi, dt.s, dt.tz);
}

function parseDuration(v: string): number | null {
  const m = v.match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!m) return null;
  const sec = (+(m[2] ?? 0)) * 7 * DAY + (+(m[3] ?? 0)) * DAY + (+(m[4] ?? 0)) * 3600 + (+(m[5] ?? 0)) * 60 + +(m[6] ?? 0);
  return m[1] === "-" ? -sec : sec;
}

function unescapeText(v: string): string {
  return v.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1").trim();
}

export function parseICS(text: string): VEvent[] {
  const out: VEvent[] = [];
  let cur: Partial<VEvent> | null = null;
  let depth = 0; // nested blocks inside a VEVENT (VALARM)
  for (const line of unfold(text)) {
    if (line === "BEGIN:VEVENT") {
      cur = { exdates: [], transparent: false, cancelled: false, rrule: null, recurrenceId: null, end: null, durationSec: null, summary: null };
      depth = 0;
      continue;
    }
    if (!cur) continue;
    if (line.startsWith("BEGIN:")) {
      depth++;
      continue;
    }
    if (line.startsWith("END:") && line !== "END:VEVENT") {
      depth--;
      continue;
    }
    if (line === "END:VEVENT") {
      if (cur.uid && cur.start) out.push(cur as VEvent);
      cur = null;
      continue;
    }
    if (depth > 0) continue;
    const p = parseLine(line);
    if (!p) continue;
    switch (p.name) {
      case "UID":
        cur.uid = p.value.trim();
        break;
      case "DTSTART":
        cur.start = parseDT(p.value, p.params) ?? undefined;
        break;
      case "DTEND":
        cur.end = parseDT(p.value, p.params);
        break;
      case "DURATION":
        cur.durationSec = parseDuration(p.value.trim());
        break;
      case "RRULE":
        cur.rrule = Object.fromEntries(p.value.split(";").map((kv) => kv.split("=") as [string, string]).map(([k, v]) => [k.toUpperCase(), v]));
        break;
      case "EXDATE":
        for (const v of p.value.split(",")) {
          const dt = parseDT(v, p.params);
          if (dt) cur.exdates!.push(toUnix(dt));
        }
        break;
      case "RECURRENCE-ID": {
        const dt = parseDT(p.value, p.params);
        if (dt) cur.recurrenceId = toUnix(dt);
        break;
      }
      case "TRANSP":
        cur.transparent = p.value.trim().toUpperCase() === "TRANSPARENT";
        break;
      case "STATUS":
        cur.cancelled = p.value.trim().toUpperCase() === "CANCELLED";
        break;
      case "SUMMARY":
        cur.summary = unescapeText(p.value).slice(0, 120) || null;
        break;
    }
  }
  return out;
}

// ---------------------------------------------------------------- recurrence

const WD = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

function addDaysYMD(y: number, mo: number, d: number, n: number): [number, number, number] {
  const t = new Date(Date.UTC(y, mo - 1, d + n));
  return [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()];
}
const dayNum = (y: number, mo: number, d: number) => Math.floor(Date.UTC(y, mo - 1, d) / 86400000);
const weekdayOf = (y: number, mo: number, d: number) => new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
const daysInMonth = (y: number, mo: number) => new Date(Date.UTC(y, mo, 0)).getUTCDate();

/** The nth (1..5, or -1..-5) given weekday of a month, or null. */
function nthWeekday(y: number, mo: number, wd: number, n: number): number | null {
  const dim = daysInMonth(y, mo);
  const days: number[] = [];
  for (let d = 1; d <= dim; d++) if (weekdayOf(y, mo, d) === wd) days.push(d);
  const v = n > 0 ? days[n - 1] : days[days.length + n];
  return v ?? null;
}

/** Start instants (unix) of every occurrence of a recurring event up to `until`. */
function occurrences(ev: VEvent, until: number): number[] {
  const r = ev.rrule!;
  const freq = r.FREQ;
  const interval = Math.max(1, +(r.INTERVAL ?? 1));
  const count = r.COUNT ? +r.COUNT : Infinity;
  const untilDT = r.UNTIL ? parseDT(r.UNTIL, {}) : null;
  const ruleUntil = untilDT ? (untilDT.allDay ? toUnix(untilDT) + DAY - 1 : toUnix(untilDT)) : Infinity;
  const limit = Math.min(until, ruleUntil);
  const s = ev.start;
  const at = (y: number, mo: number, d: number) => toUnix({ ...s, y, mo, d });
  const out: number[] = [];
  let n = 0;
  const s0 = toUnix(s);
  const limitDay = Number.isFinite(limit) ? Math.floor(limit / DAY) + 1 : Infinity;
  const push = (y: number, mo: number, d: number): boolean => {
    const t = at(y, mo, d);
    if (t < s0) return true;
    if (t > limit || n >= count) return false;
    n++;
    out.push(t);
    return true;
  };
  const byday = (r.BYDAY ?? "").split(",").filter(Boolean);
  const start0 = dayNum(s.y, s.mo, s.d);
  const MAX_DAYS = 365 * 30;

  if (freq === "DAILY" || freq === "WEEKLY") {
    const wds = freq === "WEEKLY" ? (byday.length ? byday.map((b) => WD.indexOf(b.slice(-2))) : [weekdayOf(s.y, s.mo, s.d)]) : null;
    // Weeks start on Monday (WKST default).
    const mondayOf = (dn: number) => dn - ((new Date(dn * 86400000).getUTCDay() + 6) % 7);
    const week0 = mondayOf(start0);
    for (let i = 0; i < MAX_DAYS; i++) {
      const [y, mo, d] = addDaysYMD(s.y, s.mo, s.d, i);
      const dn = start0 + i;
      let ok: boolean;
      if (freq === "DAILY") ok = i % interval === 0;
      else ok = wds!.includes(weekdayOf(y, mo, d)) && ((mondayOf(dn) - week0) / 7) % interval === 0;
      if (dn > limitDay) break;
      if (ok && !push(y, mo, d)) break;
    }
  } else if (freq === "MONTHLY" || freq === "YEARLY") {
    const step = freq === "MONTHLY" ? interval : interval * 12;
    for (let k = 0; k < 12 * 30; k += step) {
      const tot = s.mo - 1 + k;
      const y = s.y + Math.floor(tot / 12);
      const mo = (tot % 12) + 1;
      if (zonedToUnix(y, mo, 1, 0, 0, 0, BUSINESS_TZ) > limit) break;
      let days: number[] = [];
      if (freq === "MONTHLY" && byday.length) {
        for (const b of byday) {
          const m = b.match(/^([+-]?\d)?(SU|MO|TU|WE|TH|FR|SA)$/);
          if (!m) continue;
          const nth = m[1] ? +m[1] : 0;
          if (nth) {
            const v = nthWeekday(y, mo, WD.indexOf(m[2]), nth);
            if (v) days.push(v);
          } else for (let d = 1; d <= daysInMonth(y, mo); d++) if (weekdayOf(y, mo, d) === WD.indexOf(m[2])) days.push(d);
        }
      } else if (r.BYMONTHDAY) {
        days = r.BYMONTHDAY.split(",").map(Number).map((v) => (v < 0 ? daysInMonth(y, mo) + v + 1 : v));
      } else days = [s.d];
      if (freq === "YEARLY" && mo !== s.mo) continue;
      let stop = false;
      for (const d of days.filter((v) => v >= 1 && v <= daysInMonth(y, mo)).sort((a, b) => a - b)) {
        if (!push(y, mo, d)) {
          stop = true;
          break;
        }
      }
      if (stop) break;
    }
  } else {
    out.push(toUnix(s));
  }
  return out;
}

// ---------------------------------------------------------------- busy list

/** Busy intervals overlapping [from, to), recurring events expanded. */
export function busyFromICS(text: string, from: number, to: number): Busy[] {
  const events = parseICS(text);
  const overrides = new Map<string, Set<number>>();
  for (const e of events) {
    if (e.recurrenceId === null) continue;
    if (!overrides.has(e.uid)) overrides.set(e.uid, new Set());
    overrides.get(e.uid)!.add(e.recurrenceId);
  }
  const out: Busy[] = [];
  for (const e of events) {
    if (e.transparent || e.cancelled) continue;
    const s0 = toUnix(e.start);
    const len = e.end ? toUnix(e.end) - s0 : e.durationSec ?? (e.start.allDay ? DAY : 0);
    if (len <= 0) continue;
    const starts = e.rrule && e.recurrenceId === null ? occurrences(e, to) : [s0];
    const skip = new Set([...e.exdates, ...(e.rrule ? (overrides.get(e.uid) ?? []) : [])]);
    for (const st of starts) {
      if (e.rrule && skip.has(st)) continue;
      // All-day lengths are counted in days, so a DST change does not shift them.
      let end = st + len;
      if (e.start.allDay) {
        const days = Math.max(1, Math.round(len / DAY));
        const dt = new Date(st * 1000 + 12 * 3600 * 1000);
        const [y, mo, d] = [dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()];
        const [y2, mo2, d2] = addDaysYMD(y, mo, d, days);
        end = zonedToUnix(y2, mo2, d2, 0, 0, 0, BUSINESS_TZ);
      }
      if (end <= from || st >= to) continue;
      out.push({ start: st, end, allDay: e.start.allDay, summary: e.summary });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/**
 * Fetch the feed and replace the stored busy times. On any failure the
 * previous times are kept, so a Google hiccup never opens up busy slots.
 */
export async function syncGoogleBusy(d: D1Database, url: string | undefined, now: number): Promise<{ ok: boolean; count: number; error?: string }> {
  const record = (ok: boolean, count: number, error: string | null) =>
    d
      .prepare(
        `INSERT INTO calendar_sync (source, last_attempt_at, last_ok_at, last_error, busy_count) VALUES ('google', ?1, CASE WHEN ?2 THEN ?1 END, ?3, ?4)
         ON CONFLICT(source) DO UPDATE SET last_attempt_at = ?1, last_ok_at = CASE WHEN ?2 THEN ?1 ELSE last_ok_at END, last_error = ?3,
           busy_count = CASE WHEN ?2 THEN ?4 ELSE busy_count END`,
      )
      .bind(now, ok ? 1 : 0, error, count)
      .run();
  if (!url) return { ok: false, count: 0, error: "not set up" };
  if (!/^https:\/\//.test(url)) {
    await record(false, 0, "The calendar address must start with https://");
    return { ok: false, count: 0, error: "bad address" };
  }
  let text: string;
  try {
    const res = await fetch(url, { headers: { accept: "text/calendar" }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`Google answered ${res.status}${res.status === 404 ? " — the private address may have been reset" : ""}`);
    text = await res.text();
    if (!text.includes("BEGIN:VCALENDAR")) throw new Error("That address did not return a calendar.");
  } catch (e) {
    const msg = (e as Error).message.slice(0, 300);
    await record(false, 0, msg);
    return { ok: false, count: 0, error: msg };
  }
  const busy = busyFromICS(text, now - DAY, now + 180 * DAY);
  const stmts = [d.prepare("DELETE FROM calendar_busy WHERE source = 'google'")];
  for (const b of busy)
    stmts.push(d.prepare("INSERT INTO calendar_busy (source, start, end, all_day, summary) VALUES ('google', ?, ?, ?, ?)").bind(b.start, b.end, b.allDay ? 1 : 0, b.summary));
  for (let i = 0; i < stmts.length; i += 200) await d.batch(stmts.slice(i, i + 200));
  await record(true, busy.length, null);
  return { ok: true, count: busy.length };
}

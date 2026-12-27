/**
 * iCalendar + MIME construction for Solvo visit invitations.
 *
 * Lifted from ~/calendar-broker/src/ical.js, which has been sending real
 * invitations that render Accept/Decline in Gmail and Apple Mail since
 * 2026-08-30. Do not "modernise" this onto env.EMAIL.send({html,text}):
 * that API rejects a custom Content-Type with E_HEADER_USE_API_FIELD, and an
 * invitation IS a `text/calendar; method=REQUEST` body part. Clients decide
 * something is an invitation from that Content-Type, not from an attachment.
 */

export function escapeText(s: string): string {
  return String(s ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** RFC 5545 line folding at 75 octets. */
export function fold(line: string): string {
  if (line.length <= 75) return line;
  const out: string[] = [];
  let rest = line;
  out.push(rest.slice(0, 75));
  rest = rest.slice(75);
  while (rest.length > 74) {
    out.push(" " + rest.slice(0, 74));
    rest = rest.slice(74);
  }
  if (rest.length) out.push(" " + rest);
  return out.join("\r\n");
}

/** UTC stamp: 20260104T143000Z. No VTIMEZONE block needed. */
export function stamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

export type IcsAttendee = { email: string; name?: string };

export function buildICS(opts: {
  /** PUBLISH is a plain "Add to calendar" file (C14-03), not an invitation. */
  method: "REQUEST" | "CANCEL" | "PUBLISH";
  uid: string;
  sequence: number;
  summary: string;
  description?: string;
  location?: string;
  dtstart: Date;
  dtend: Date;
  organizer: { name: string; email: string };
  attendees: IcsAttendee[];
  status?: string;
}): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "PRODID:-//Solvo Home Services//Visit//EN",
    "VERSION:2.0",
    "CALSCALE:GREGORIAN",
    `METHOD:${opts.method}`,
    "BEGIN:VEVENT",
    `UID:${opts.uid}`,
    `SEQUENCE:${opts.sequence}`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(opts.dtstart)}`,
    `DTEND:${stamp(opts.dtend)}`,
    `SUMMARY:${escapeText(opts.summary)}`,
  ];
  if (opts.description) lines.push(`DESCRIPTION:${escapeText(opts.description)}`);
  if (opts.location) lines.push(`LOCATION:${escapeText(opts.location)}`);
  lines.push(
    `ORGANIZER;CN=${escapeText(opts.organizer.name)}:mailto:${opts.organizer.email}`,
  );
  for (const a of opts.attendees) {
    lines.push(
      `ATTENDEE;CN=${escapeText(a.name || a.email)};ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:${a.email}`,
    );
  }
  lines.push(`STATUS:${opts.status || (opts.method === "CANCEL" ? "CANCELLED" : "CONFIRMED")}`);
  lines.push("END:VEVENT", "END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

function b64(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/(.{76})/g, "$1\r\n");
}

/** Encode a header value that may contain non-ASCII (RFC 2047). */
function encodeHeader(s: string): string {
  if (/^[\x00-\x7F]*$/.test(s)) return s;
  return `=?UTF-8?B?${b64(s).replace(/\r\n/g, "")}?=`;
}

/** Plain message (no invitation). */
export function buildPlainMIME(opts: {
  from: string;
  fromName: string;
  to: string;
  subject: string;
  text: string;
  html?: string;
}): string {
  const boundary = `=_sv_${crypto.randomUUID().replace(/-/g, "")}`;
  const head = [
    `From: ${encodeHeader(opts.fromName)} <${opts.from}>`,
    `To: ${opts.to}`,
    `Subject: ${encodeHeader(opts.subject)}`,
    `Message-ID: <${crypto.randomUUID()}@solvohome.com>`,
    `Date: ${new Date().toUTCString()}`,
    "MIME-Version: 1.0",
  ];
  if (!opts.html) {
    return [
      ...head,
      "Content-Type: text/plain; charset=UTF-8",
      "Content-Transfer-Encoding: base64",
      "",
      b64(opts.text),
      "",
    ].join("\r\n");
  }
  return [
    ...head,
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    b64(opts.text),
    "",
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    b64(opts.html),
    "",
    `--${boundary}--`,
    "",
  ].join("\r\n");
}

/** multipart/alternative carrying the invitation. */
export function buildInviteMIME(opts: {
  from: string;
  fromName: string;
  to: string;
  subject: string;
  text: string;
  ics: string;
  method: "REQUEST" | "CANCEL";
}): string {
  const boundary = `=_sv_${crypto.randomUUID().replace(/-/g, "")}`;
  return [
    `From: ${encodeHeader(opts.fromName)} <${opts.from}>`,
    `To: ${opts.to}`,
    `Subject: ${encodeHeader(opts.subject)}`,
    `Message-ID: <${crypto.randomUUID()}@solvohome.com>`,
    `Date: ${new Date().toUTCString()}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    b64(opts.text),
    "",
    `--${boundary}`,
    `Content-Type: text/calendar; charset=UTF-8; method=${opts.method}`,
    "Content-Transfer-Encoding: base64",
    "",
    b64(opts.ics),
    "",
    `--${boundary}--`,
    "",
  ].join("\r\n");
}

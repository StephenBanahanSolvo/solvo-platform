/**
 * C6-13: the enquiry form's spam check. Nothing caught is thrown away: it is
 * saved with the reason and shown under Spam on Admin → Enquiries (A3-10),
 * but sends no emails and raises no office notification.
 */

import { db, env } from "./db";

/** A person takes longer than this to fill in the form. */
export const MIN_FORM_SECONDS = 3;

/** Sales pitches: SEO, web design and the like. ("Your website" and our own address are left out: customers say them too.) */
const PITCH = [
  /\bseo\b/i,
  /search engines?/i,
  /online (visibility|presence)/i,
  /backlinks?/i,
  /(first|top) page (of|on) google/i,
  /google (rank|ranking|search results)/i,
  /web ?design/i,
  /digital marketing/i,
  /guest post/i,
  /lead generation/i,
  /(more|increase|boost)( your)?( website)? traffic/i,
];

export function spamReason(f: {
  honeypot: string;
  renderedAt: number | null;
  now: number;
  name: string;
  description: string;
}): string | null {
  if (f.honeypot) return "Filled in the hidden field that only bots see";
  if (!f.renderedAt) return "Sent without loading the form";
  if (f.now - f.renderedAt < MIN_FORM_SECONDS) return "Sent too fast to have been typed";
  if (PITCH.some((p) => p.test(f.description))) return "Reads like a sales pitch (SEO, web design or similar)";
  const desc = f.description.trim();
  // One word that does not read as a word ("Leak" or "Boiler" is a real, if short, enquiry).
  if (desc && !/\s/.test(desc) && randomLooking(desc)) return "Description is a single random-looking word";
  if (/\d/.test(f.name) && !/\s/.test(f.name.trim())) return "Name looks random";
  return null;
}

/** Digits mixed in, a capital after a small letter, no vowels, or a long consonant run. */
function randomLooking(w: string): boolean {
  return /\d/.test(w) || /[a-z][A-Z]/.test(w) || !/[aeiouy]/i.test(w) || /[bcdfghjklmnpqrstvwxz]{5,}/i.test(w);
}

/**
 * A3-10: delete enquiries for good — the row, its photos and videos (R2 and
 * media rows) and the office notifications that point at it. The audit line
 * keeps only the id and why, never what the enquiry said.
 */
export async function deleteEnquiries(ids: string[]): Promise<number> {
  if (!ids.length) return 0;
  const d = await db();
  const e = await env();
  let n = 0;
  for (const id of ids) {
    const { results } = await d.prepare("SELECT r2_key FROM media WHERE enquiry_id = ?").bind(id).all<{ r2_key: string }>();
    for (const m of results ?? []) await e.MEDIA.delete(m.r2_key);
    const r = await d.batch([
      d.prepare("DELETE FROM media WHERE enquiry_id = ?").bind(id),
      d.prepare("DELETE FROM notifications WHERE link = ?").bind(`/admin/enquiries/${id}`),
      d.prepare("DELETE FROM enquiries WHERE id = ?").bind(id),
    ]);
    n += r[2].meta.changes ?? 0;
  }
  return n;
}

/**
 * X-23: a sign-up name that is not a name (bots put adverts there, so that our
 * own emails carry them): too long, links, emoji, or symbols no name has.
 */
export function badName(name: string): boolean {
  const n = name.trim();
  return (
    n.length > 60 ||
    /https?:|www\.|\.(com|net|org|xyz|ru|io|ly|me|top|club|bet|win)\b|\/\//i.test(n) ||
    /\p{Extended_Pictographic}/u.test(n) ||
    /[*$@<>{}\[\]|#%=+_~^]/.test(n)
  );
}

/**
 * The name used to greet someone by email: their first name only, and only if
 * it reads as a name, so nothing typed into a form can ride along in our mail.
 */
export function greetName(name: string | null | undefined): string {
  const first = (name ?? "").trim().split(/\s+/)[0] ?? "";
  return /^[\p{L}][\p{L}'’.-]{0,29}$/u.test(first) ? first : "";
}

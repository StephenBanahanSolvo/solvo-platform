/**
 * X-25: account set-up for clients the office made from an enquiry (A3-06).
 *
 * Converting an enquiry makes a client record with password_hash 'unclaimed':
 * the person never signed up and cannot sign in. Every email to them that
 * links into the app carries instead a one-time link to set a password, which
 * then opens the page the email was about. The link is an ordinary 'reset'
 * token (src/app/api/auth/reset) that lasts 14 days instead of one hour.
 *
 * No next/headers here: the Cron worker (src/worker.ts) uses this too.
 */

export const UNCLAIMED = "unclaimed";
export const SETUP_LINK_DAYS = 14;

function token(): string {
  const a = crypto.getRandomValues(new Uint8Array(32));
  return [...a].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Only an in-app client path: no scheme, no //host, no control characters. */
export function safeNext(raw: string | null | undefined): string {
  const v = (raw ?? "").trim();
  if (!v.startsWith("/") || v.startsWith("//") || v.startsWith("/\\")) return "/dashboard";
  if (/[\x00-\x1f]/.test(v) || v.length > 200) return "/dashboard";
  if (!/^\/(jobs|dashboard|account)(\/|$|\?|#)/.test(v)) return "/dashboard";
  return v;
}

/** A fresh one-time set-up link for this client, opening `next` once used. */
export async function setupLink(d: D1Database, siteUrl: string, userId: string, next: string): Promise<string> {
  const t = token();
  const id = crypto.randomUUID().replace(/-/g, "").toUpperCase().slice(0, 26);
  await d
    .prepare("INSERT INTO email_tokens (id, user_id, kind, token_hash, expires_at) VALUES (?, ?, 'reset', ?, ?)")
    .bind(id, userId, await sha256hex(t), Math.floor(Date.now() / 1000) + SETUP_LINK_DAYS * 86400)
    .run();
  const u = new URL("/reset", siteUrl);
  u.searchParams.set("token", t);
  u.searchParams.set("setup", "1");
  u.searchParams.set("next", safeNext(next));
  return u.toString();
}

/** The lines that replace a plain link in an email to a client who has no password yet. */
export function setupLines(link: string): string {
  return `You don't have a password for your Solvo account yet. Set one with this link and you'll go straight to it (the link works once, for ${SETUP_LINK_DAYS} days):\n\n${link}`;
}

import { headers } from "next/headers";
import { env } from "./db";

/**
 * Hosts that may override SITE_URL for the redirect base.
 *
 * Every form here posts to a route handler that answers with an ABSOLUTE
 * redirect built from SITE_URL. On any target that is not production — a
 * Cloudflare version URL, a local preview — that sends the browser out of the
 * target and into production mid-flow: the session cookie was set on the test
 * host, is not sent to production, and the run fails as "login does not
 * work", with a green build and no error anywhere.
 *
 * So the request's own host wins, but ONLY for hosts that could never be a
 * customer-facing name. Anything else falls back to SITE_URL, which means a
 * forged Host header cannot turn these redirects into an open redirect.
 */
function isTestHost(host: string): boolean {
  const name = host.split(":")[0].toLowerCase();
  return (
    name.endsWith(".workers.dev") ||
    name === "localhost" ||
    name === "127.0.0.1"
  );
}

/** Redirect helper for form-post route handlers. */
export async function redirectTo(path: string, status = 303): Promise<Response> {
  const e = await env();
  let base: string = e.SITE_URL || "https://solvohome.com";

  try {
    const h = await headers();
    const host = h.get("host") ?? "";
    if (host && isTestHost(host)) {
      const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
      base = `${proto}://${host}`;
    }
  } catch {
    // No request context (should not happen in a route handler). SITE_URL it is.
  }

  return new Response(null, {
    status,
    headers: { Location: new URL(path, base).toString() },
  });
}

/** Back to a form with a human-readable error in the query string. */
export async function formError(path: string, message: string) {
  const sep = path.includes("?") ? "&" : "?";
  return redirectTo(`${path}${sep}error=${encodeURIComponent(message)}`);
}

/**
 * Where a form post should send the admin back to.
 *
 * The same action (activate a membership, mark an enquiry handled) is now
 * offered from several pages, and landing back on /admin every time loses
 * your place. Only an in-app admin path is honoured: anything with a scheme,
 * a protocol-relative "//host" or a path outside /admin falls back, so this
 * cannot be turned into an open redirect by a crafted form post.
 */
export function safeReturnTo(
  v: FormDataEntryValue | null,
  fallback: string,
): string {
  const raw = str(v);
  if (!raw.startsWith("/") || raw.startsWith("//")) return fallback;
  if (!raw.startsWith("/admin")) return fallback;
  if (/[\x00-\x1f]/.test(raw)) return fallback;
  return raw;
}

export function str(v: FormDataEntryValue | null): string {
  return typeof v === "string" ? v.trim() : "";
}

export function normaliseEmail(v: FormDataEntryValue | null): string {
  return str(v).toLowerCase();
}

/** Deliberately permissive: the real check is that the verification mail lands. */
export function looksLikeEmail(s: string): boolean {
  return /^[^@\s]+@[^@\s.]+\.[^@\s]+$/.test(s);
}

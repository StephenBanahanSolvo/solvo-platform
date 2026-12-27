import { db, env, now } from "./db";

/**
 * X-26: Cloudflare Turnstile and per-connection limits on the forms bots use
 * (sign-up, enquiry, forgot password).
 *
 * Turnstile is on only when both Worker secrets are set: TURNSTILE_SITE_KEY
 * and TURNSTILE_SECRET_KEY. Until then every check passes and the forms look
 * exactly as before. If Cloudflare's check service cannot be reached, the
 * form goes through (the honeypot, timer and name checks still apply), so an
 * outage elsewhere never stops a real client.
 */

type TurnstileEnv = { TURNSTILE_SITE_KEY?: string; TURNSTILE_SECRET_KEY?: string };

export async function turnstileSiteKey(): Promise<string> {
  const e = (await env()) as unknown as TurnstileEnv;
  return e.TURNSTILE_SITE_KEY && e.TURNSTILE_SECRET_KEY ? e.TURNSTILE_SITE_KEY : "";
}

export function clientIp(req: Request): string {
  return req.headers.get("cf-connecting-ip") ?? "";
}

export async function turnstileOk(form: FormData, ip: string, action: string): Promise<boolean> {
  const e = (await env()) as unknown as TurnstileEnv;
  if (!e.TURNSTILE_SITE_KEY || !e.TURNSTILE_SECRET_KEY) return true;
  const token = String(form.get("cf-turnstile-response") ?? "");
  if (!token) return false;
  try {
    const body = new FormData();
    body.set("secret", e.TURNSTILE_SECRET_KEY);
    body.set("response", token);
    if (ip) body.set("remoteip", ip);
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body,
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) {
      console.log(`turnstile: siteverify HTTP ${r.status}, letting ${action} through`);
      return true;
    }
    const j = (await r.json()) as { success?: boolean; action?: string; "error-codes"?: string[] };
    if (!j.success) console.log(`turnstile: ${action} refused ${JSON.stringify(j["error-codes"] ?? [])}`);
    return !!j.success && (!j.action || j.action === action);
  } catch (err) {
    console.log(`turnstile: siteverify unreachable (${err}), letting ${action} through`);
    return true;
  }
}

async function sha256hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * At most `max` uses of `form` per hour from one connection. Returns false
 * when over the limit (and does not count that attempt). No IP → no limit.
 */
export async function underLimit(form: string, ip: string, max: number): Promise<boolean> {
  if (!ip) return true;
  const d = await db();
  const key = await sha256hex(`${form}|${ip}`);
  const r = await d
    .prepare("SELECT COUNT(*) AS n FROM rate_hits WHERE key = ? AND created_at > ?")
    .bind(key, now() - 3600)
    .first<{ n: number }>();
  if ((r?.n ?? 0) >= max) return false;
  await d.prepare("INSERT INTO rate_hits (key, created_at) VALUES (?, ?)").bind(key, now()).run();
  return true;
}

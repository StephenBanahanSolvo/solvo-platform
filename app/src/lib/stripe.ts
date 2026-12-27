import { db, env } from "./db";

/**
 * X-15: Stripe over plain fetch (no SDK in the Worker). The key is the
 * Worker secret STRIPE_SECRET_KEY, set by Steve in the Cloudflare dashboard;
 * a test key (sk_test_) until the account is verified. The app never sees
 * card or bank details: payments happen on Stripe's hosted pages.
 */
type Secrets = { STRIPE_SECRET_KEY?: string; STRIPE_WEBHOOK_SECRET?: string };

export async function stripeSecrets(): Promise<Secrets> {
  return (await env()) as unknown as Secrets;
}

export async function stripeReady(): Promise<boolean> {
  return !!(await stripeSecrets()).STRIPE_SECRET_KEY;
}

export class StripeError extends Error {}

/** Stripe's form encoding: nested objects and arrays as a[b][0]=c. */
function encode(params: Record<string, unknown>, prefix = "", out: string[] = []): string[] {
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((item, i) => (typeof item === "object" ? encode(item as Record<string, unknown>, `${key}[${i}]`, out) : out.push(`${encodeURIComponent(`${key}[${i}]`)}=${encodeURIComponent(String(item))}`)));
    else if (typeof v === "object") encode(v as Record<string, unknown>, key, out);
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  }
  return out;
}

export async function stripe<T = Record<string, unknown>>(method: "GET" | "POST" | "DELETE", path: string, params: Record<string, unknown> = {}, idempotencyKey?: string): Promise<T> {
  const { STRIPE_SECRET_KEY: key } = await stripeSecrets();
  if (!key) throw new StripeError("Payments are not set up yet.");
  const body = encode(params).join("&");
  const url = `https://api.stripe.com/v1/${path}${method === "GET" && body ? `?${body}` : ""}`;
  const res = await fetch(url, {
    method,
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/x-www-form-urlencoded",
      "stripe-version": "2025-03-31.basil",
      ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}),
    },
    body: method === "GET" ? undefined : body,
  });
  const json = (await res.json()) as T & { error?: { message?: string } };
  if (!res.ok) throw new StripeError(json.error?.message ?? `Stripe error ${res.status}`);
  return json;
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

/** Verify a webhook's Stripe-Signature header (t=…,v1=…) against the raw body. */
export async function verifyWebhook(raw: string, header: string | null, secret: string, toleranceSec = 300): Promise<boolean> {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=") as [string, string]).filter((p) => p.length === 2));
  const t = Number(parts.t);
  const sigs = header.split(",").filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - t) > toleranceSec) return false;
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = hex(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`${t}.${raw}`)));
  return sigs.some((s) => s.length === mac.length && timingSafe(s, mac));
}

function timingSafe(a: string, b: string): boolean {
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export const cents = (eur: number) => Math.round(eur * 100);

/** The client's Stripe customer, made on first use and remembered. */
export async function customerFor(u: { id: string; email: string; name: string | null; stripe_customer_id?: string | null }): Promise<string> {
  if (u.stripe_customer_id) return u.stripe_customer_id;
  const d = await db();
  const row = await d.prepare("SELECT stripe_customer_id FROM users WHERE id = ?").bind(u.id).first<{ stripe_customer_id: string | null }>();
  if (row?.stripe_customer_id) return row.stripe_customer_id;
  const c = await stripe<{ id: string }>("POST", "customers", { email: u.email, name: u.name ?? undefined, metadata: { user_id: u.id } }, `customer-${u.id}`);
  await d.prepare("UPDATE users SET stripe_customer_id = ? WHERE id = ? AND stripe_customer_id IS NULL").bind(c.id, u.id).run();
  return c.id;
}

/** The public address Stripe sends the client back to. */
export async function siteUrl(): Promise<string> {
  return ((await env()).SITE_URL || "https://solvohome.com").replace(/\/$/, "");
}

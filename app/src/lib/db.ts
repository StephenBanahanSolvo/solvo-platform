import { getCloudflareContext } from "@opennextjs/cloudflare";

export type Env = CloudflareEnv;

export async function env(): Promise<CloudflareEnv> {
  const { env } = await getCloudflareContext({ async: true });
  return env;
}

export async function db(): Promise<D1Database> {
  return (await env()).DB;
}

/** ULID-ish: lexicographically sortable, 26 chars, Crockford base32. */
const B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export function ulid(now = Date.now()): string {
  let ts = "";
  let t = now;
  for (let i = 0; i < 10; i++) {
    ts = B32[t % 32] + ts;
    t = Math.floor(t / 32);
  }
  const rand = crypto.getRandomValues(new Uint8Array(16));
  let r = "";
  for (let i = 0; i < 16; i++) r += B32[rand[i] % 32];
  return ts + r;
}

export const now = () => Math.floor(Date.now() / 1000);

/** Settings are rows, not constants. Read-through, no cross-request cache. */
export async function settings(): Promise<Record<string, unknown>> {
  const d = await db();
  const { results } = await d.prepare("SELECT key, value FROM settings").all<{
    key: string;
    value: string;
  }>();
  const out: Record<string, unknown> = {};
  for (const r of results ?? []) {
    try {
      out[r.key] = JSON.parse(r.value);
    } catch {
      out[r.key] = r.value;
    }
  }
  return out;
}

export async function setting<T = unknown>(key: string, fallback: T): Promise<T> {
  const d = await db();
  const row = await d
    .prepare("SELECT value FROM settings WHERE key = ?")
    .bind(key)
    .first<{ value: string }>();
  if (!row) return fallback;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return row.value as unknown as T;
  }
}

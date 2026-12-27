import { cookies } from "next/headers";
import { db, ulid, now } from "./db";

export const SESSION_COOKIE = "solvo_session";
const SESSION_DAYS = 30;

/**
 * PBKDF2-HMAC-SHA256, not scrypt.
 *
 * app-mvp.md section 8 specified scrypt via node:crypto. Workers' nodejs_compat
 * does not reliably expose a non-blocking scrypt, whereas WebCrypto PBKDF2 is
 * native to workerd.
 *
 * 100,000 iterations, NOT the OWASP floor of 210,000: workerd refuses anything
 * higher outright —
 *   NotSupportedError: Pbkdf2 failed: iteration counts above 100000 are not
 *   supported (requested 210000)
 * — which is a hard platform ceiling, not a tuning choice. Learned by a 500 on
 * the first real signup, 2026-10-04. The mitigations that remain ours are a
 * 32-byte random salt per password, a 10-character minimum, and lockout after
 * 8 failures.
 *
 * Stored format: pbkdf2$<iterations>$<salt b64>$<hash b64> — the iteration
 * count travels with the hash, so if workerd ever raises the ceiling, new
 * passwords can use it without invalidating existing ones.
 */
const ITERATIONS = 100_000;

function b64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function unb64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function pbkdf2(
  password: string,
  salt: Uint8Array,
  iterations: number,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      // BufferSource: copy into a fresh ArrayBuffer to satisfy the type.
      salt: salt.slice(),
      iterations,
      hash: "SHA-256",
    },
    key,
    256,
  );
  return new Uint8Array(bits);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(32));
  const hash = await pbkdf2(password, salt, ITERATIONS);
  return `pbkdf2$${ITERATIONS}$${b64(salt)}$${b64(hash)}`;
}

export async function verifyPassword(
  password: string,
  stored: string,
): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const iterations = Number(parts[1]);
  if (!Number.isFinite(iterations) || iterations < 1000) return false;
  const salt = unb64(parts[2]);
  const expected = unb64(parts[3]);
  const actual = await pbkdf2(password, salt, iterations);
  if (actual.length !== expected.length) return false;
  // Constant-time compare.
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ expected[i];
  return diff === 0;
}

export async function sha256hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function randomToken(bytes = 32): string {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return [...a].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export type User = {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  /** 'admin' means staff of any kind; which kind is `staff_role`. */
  role: "client" | "admin";
  staff_role: "owner" | "office" | "technician" | null;
  finance_access: number;
  is_member: number;
  /** BR-48: set when a client chose to join and the first payment has not arrived yet. */
  membership_requested_at: number | null;
  client_code: string | null;
  email_verified_at: number | null;
  /** X-19: the terms version this person last accepted (null = never). */
  terms_version: string | null;
};

/** Create a session and set the cookie. Only the hash is stored. */
export async function createSession(userId: string, userAgent?: string) {
  const token = randomToken();
  const d = await db();
  const expires = now() + SESSION_DAYS * 86400;
  await d
    .prepare(
      "INSERT INTO sessions (id, user_id, token_hash, expires_at, user_agent) VALUES (?, ?, ?, ?, ?)",
    )
    .bind(ulid(), userId, await sha256hex(token), expires, userAgent ?? null)
    .run();
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    const d = await db();
    await d
      .prepare("DELETE FROM sessions WHERE token_hash = ?")
      .bind(await sha256hex(token))
      .run();
  }
  jar.delete(SESSION_COOKIE);
}

export async function currentUser(): Promise<User | null> {
  let token: string | undefined;
  try {
    const jar = await cookies();
    token = jar.get(SESSION_COOKIE)?.value;
  } catch {
    return null;
  }
  if (!token) return null;
  const d = await db();
  const row = await d
    .prepare(
      `SELECT u.id, u.email, u.name, u.phone, u.role, u.staff_role, u.finance_access,
              u.is_member, u.membership_requested_at, u.client_code, u.email_verified_at, u.last_active_at, u.terms_version
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ? AND s.expires_at > ?`,
    )
    .bind(await sha256hex(token), now())
    .first<User & { last_active_at: number | null }>();
  if (!row) return null;
  // BR-52: any signed-in use is activity, and cancels a pending deletion.
  // Written at most every 12 hours, so ordinary page views cost no write.
  const t = now();
  if (!row.last_active_at || row.last_active_at < t - 12 * 3600) {
    try {
      await d
        .prepare("UPDATE users SET last_active_at = ?, retention_warned_at = NULL, retention_reminded_at = NULL, retention_delete_at = NULL WHERE id = ?")
        .bind(t, row.id)
        .run();
    } catch {}
  }
  const { last_active_at: _, ...user } = row;
  return user;
}

export async function requireUser(): Promise<User> {
  const u = await currentUser();
  if (!u) throw new Error("UNAUTHENTICATED");
  return u;
}

/** Owner or Office. Technicians are staff but not the office (A9-01). */
export async function requireAdmin(): Promise<User> {
  const u = await currentUser();
  if (!u || u.role !== "admin" || u.staff_role === "technician")
    throw new Error("FORBIDDEN");
  return u;
}

/** Lockout: 8 failures locks the account for 15 minutes. */
export const MAX_FAILED = 8;
export const LOCK_SECONDS = 15 * 60;

/** A4-15: load a person by id, in the same shape as the signed-in user (for "See as client"). */
export async function userById(id: string): Promise<User | null> {
  const d = await db();
  return d
    .prepare(
      `SELECT id, email, name, phone, role, staff_role, finance_access,
              is_member, membership_requested_at, client_code, email_verified_at, terms_version
         FROM users WHERE id = ?`,
    )
    .bind(id)
    .first<User>();
}

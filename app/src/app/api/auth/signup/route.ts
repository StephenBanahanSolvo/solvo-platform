import { clientIp, turnstileOk, underLimit } from "@/lib/turnstile";
import { TERMS_VERSION } from "@/lib/terms";
import { NextRequest } from "next/server";
import { db, ulid, now, env } from "@/lib/db";
import { hashPassword, createSession, randomToken, sha256hex } from "@/lib/auth";
import { formError, redirectTo, str, normaliseEmail, looksLikeEmail } from "@/lib/http";
import { sendPlain } from "@/lib/email";
import { badName, greetName } from "@/lib/spam";
import { UNCLAIMED } from "@/lib/claim";
import { sendSetupEmail } from "@/lib/claim-mail";

export const dynamic = "force-dynamic";

const CONSENT_VERSION = "2026-10-04";

/** 'Murphy' -> 'MUR01'. Falls back to SOL when there are no usable letters. */
function clientCode(name: string, seq: number): string {
  const letters = (name.split(/\s+/).pop() || name)
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
  const stem = (letters.slice(0, 3) || "SOL").padEnd(3, "X");
  return `${stem}${String(seq).padStart(2, "0")}`;
}

export async function POST(req: NextRequest) {
  const form = await req.formData();
  // C5-02 step 1 is the account only: name, email, password (and consent,
  // C5-07). Phone and property are step 2, on /join.
  const name = str(form.get("name"));
  const email = normaliseEmail(form.get("email"));
  const phone = str(form.get("phone"));
  const password = str(form.get("password"));
  const address = str(form.get("address"));
  const consent = str(form.get("consent")) === "1";

  if (!name) return formError("/signup", "Please tell us your name.");
  // X-23: bots. The hidden field, the time since the form loaded, and a name that is not a name.
  const renderedAt = Number(str(form.get("form_t"))) || 0;
  if (str(form.get("hp_extra")) || !renderedAt || now() - renderedAt < 3 || badName(name))
    return formError("/signup", "Please check your details and try again: just your name in the name box.");
  // X-26: Cloudflare Turnstile (when its keys are set) and at most 5 sign-ups an hour from one connection.
  const ip = clientIp(req);
  if (!(await turnstileOk(form, ip, "signup"))) return formError("/signup", "The security check did not finish. Please wait a moment and try again.");
  if (!(await underLimit("signup", ip, 5))) return formError("/signup", "Too many tries from this connection. Please try again in an hour, or message us on WhatsApp.");
  if (!looksLikeEmail(email))
    return formError("/signup", "That email address does not look right.");
  if (password.length < 10)
    return formError("/signup", "Your password needs at least 10 characters.");
  if (password !== str(form.get("password_confirm")))
    return formError("/signup", "The two passwords did not match. Please type them again.");
  if (!consent)
    return formError("/signup", "We need your agreement in order to store your details.");

  const d = await db();

  const existing = await d
    .prepare("SELECT id, email, name, password_hash FROM users WHERE email = ?")
    .bind(email)
    .first<{ id: string; email: string; name: string | null; password_hash: string }>();
  // X-25: made by the office from an enquiry, never set up. Email the set-up link.
  if (existing?.password_hash === UNCLAIMED) {
    await sendSetupEmail(existing);
    return redirectTo("/signup?setup=1");
  }
  if (existing) {
    return formError(
      "/signup",
      "There is already an account with that email address. Try signing in instead.",
    );
  }

  // J-02: client numbers count up across real clients. Test fixtures
  // (bin/fixture, ids starting E2E) never take part.
  const seqRow = await d
    .prepare("SELECT COALESCE(MAX(client_seq), 0) AS n FROM users WHERE id NOT LIKE 'E2E%'")
    .first<{ n: number }>();
  const seq = (seqRow?.n ?? 0) + 1;

  const userId = ulid();
  const isFirstUser = seq === 1;

  await d
    .prepare(
      `INSERT INTO users
         (id, email, password_hash, name, phone, role, client_seq, client_code,
          consent_at, consent_version, signup_step, terms_version, terms_accepted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      userId,
      email,
      await hashPassword(password),
      name,
      phone || null,
      // The very first account to sign up is the admin (Steve/Sam bootstrap).
      // Documented in AGENTS.md; demote or promote later with a D1 command.
      isFirstUser ? "admin" : "client",
      seq,
      clientCode(name, seq),
      now(),
      CONSENT_VERSION,
      2,
      TERMS_VERSION, // X-19: the same tick accepts the terms (C5-07)
      now(),
    )
    .run();

  await d
    .prepare(
      "INSERT INTO properties (id, user_id, label, address_text) VALUES (?, ?, 'Home', ?)",
    )
    .bind(ulid(), userId, address || null)
    .run();

  // Email verification link.
  const token = randomToken();
  await d
    .prepare(
      "INSERT INTO email_tokens (id, user_id, kind, token_hash, expires_at) VALUES (?, ?, 'verify', ?, ?)",
    )
    .bind(ulid(), userId, await sha256hex(token), now() + 7 * 86400)
    .run();

  const e = await env();
  // X-23: a cap on verification emails, so a wave of sign-ups can never use up
  // the daily sending allowance that proposals and reminders depend on. Anyone
  // over the cap can send themselves the link later from their dashboard.
  const lastHour = await d
    .prepare("SELECT COUNT(*) AS n FROM email_log WHERE template = 'verify' AND created_at > ?")
    .bind(now() - 3600)
    .first<{ n: number }>();
  if ((lastHour?.n ?? 0) < 40) await sendPlain({
    to: email,
    subject: "Confirm your email address",
    template: "verify",
    relatedId: userId,
    text: `Hello${greetName(name) ? " " + greetName(name) : ""},

Thank you for creating a Solvo account. Please confirm this email address:

${e.SITE_URL}/verify?token=${token}

The link works for seven days. If you did not create the account you can ignore this message.

Solvo Home Services
Home maintenance, engineered.`,
  });

  await createSession(userId, req.headers.get("user-agent") ?? undefined);
  return redirectTo("/join?welcome=1");
}

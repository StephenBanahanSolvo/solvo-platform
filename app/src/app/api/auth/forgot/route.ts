import { clientIp, turnstileOk, underLimit } from "@/lib/turnstile";
import { NextRequest } from "next/server";
import { db, ulid, now, env } from "@/lib/db";
import { randomToken, sha256hex } from "@/lib/auth";
import { formError, redirectTo, normaliseEmail } from "@/lib/http";
import { sendPlain } from "@/lib/email";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const email = normaliseEmail(form.get("email"));
  // X-26: Turnstile (when set) and at most 5 requests an hour from one connection.
  const ip = clientIp(req);
  if (!(await turnstileOk(form, ip, "forgot"))) return formError("/forgot", "The security check did not finish. Please wait a moment and try again.");
  if (!(await underLimit("forgot", ip, 5))) return formError("/forgot", "Too many tries from this connection. Please try again in an hour, or message us on WhatsApp.");

  const d = await db();
  const user = await d
    .prepare("SELECT id, name FROM users WHERE email = ?")
    .bind(email)
    .first<{ id: string; name: string | null }>();

  // Always report the same thing, whether or not the account exists.
  if (user) {
    const token = randomToken();
    await d
      .prepare(
        "INSERT INTO email_tokens (id, user_id, kind, token_hash, expires_at) VALUES (?, ?, 'reset', ?, ?)",
      )
      .bind(ulid(), user.id, await sha256hex(token), now() + 3600)
      .run();

    const e = await env();
    await sendPlain({
      to: email,
      subject: "Set a new password",
      template: "reset",
      relatedId: user.id,
      text: `Hello${user.name ? " " + user.name : ""},

Someone asked to reset the password on your Solvo account. To set a new one:

${e.SITE_URL}/reset?token=${token}

The link works for one hour. If this was not you, nothing has changed and you can ignore this message.

Solvo Home Services
Home maintenance, engineered.`,
    });
  }

  return redirectTo("/forgot?sent=1");
}

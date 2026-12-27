import { greetName } from "@/lib/spam";
import { db, ulid, now, env } from "@/lib/db";
import { currentUser, randomToken, sha256hex } from "@/lib/auth";
import { redirectTo } from "@/lib/http";
import { sendPlain } from "@/lib/email";

export const dynamic = "force-dynamic";

export async function POST() {
  const user = await currentUser();
  if (!user) return redirectTo("/login");
  if (user.email_verified_at) return redirectTo("/dashboard");

  const d = await db();
  const token = randomToken();
  await d
    .prepare(
      "INSERT INTO email_tokens (id, user_id, kind, token_hash, expires_at) VALUES (?, ?, 'verify', ?, ?)",
    )
    .bind(ulid(), user.id, await sha256hex(token), now() + 7 * 86400)
    .run();

  const e = await env();
  await sendPlain({
    to: user.email,
    subject: "Confirm your email address",
    template: "verify-resend",
    relatedId: user.id,
    text: `Hello${greetName(user.name) ? " " + greetName(user.name) : ""},

Here is a fresh link to confirm your email address:

${e.SITE_URL}/verify?token=${token}

The link works for seven days.

Solvo Home Services
Home maintenance, engineered.`,
  });

  return redirectTo("/dashboard?resent=1");
}

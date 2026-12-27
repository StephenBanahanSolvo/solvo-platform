import { NextRequest } from "next/server";
import { db, now } from "@/lib/db";
import { hashPassword, sha256hex, createSession } from "@/lib/auth";
import { formError, redirectTo, str } from "@/lib/http";
import { safeNext } from "@/lib/claim";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const token = str(form.get("token"));
  const password = str(form.get("password"));
  const next = safeNext(str(form.get("next")));
  const back = (t: string) =>
    `/reset?token=${encodeURIComponent(t)}${str(form.get("setup")) ? "&setup=1" : ""}&next=${encodeURIComponent(next)}`;

  if (!token) return formError("/reset", "This reset link is missing its code.");
  if (password.length < 10)
    return formError(
      back(token),
      "Your password needs at least 10 characters.",
    );
  if (password !== str(form.get("password_confirm")))
    return formError(
      back(token),
      "The two passwords did not match. Please type them again.",
    );

  const d = await db();
  const row = await d
    .prepare(
      `SELECT id, user_id, expires_at, used_at FROM email_tokens
        WHERE token_hash = ? AND kind = 'reset'`,
    )
    .bind(await sha256hex(token))
    .first<{
      id: string;
      user_id: string;
      expires_at: number;
      used_at: number | null;
    }>();

  if (!row || row.used_at || row.expires_at <= now()) {
    return formError(
      "/forgot",
      "That reset link has expired or has already been used. Ask for a new one.",
    );
  }

  await d
    .prepare(
      // Opening the emailed link proves the address, so it counts as verified (X-25).
      "UPDATE users SET password_hash = ?, failed_logins = 0, locked_until = NULL, email_verified_at = COALESCE(email_verified_at, ?), updated_at = ? WHERE id = ?",
    )
    .bind(await hashPassword(password), now(), now(), row.user_id)
    .run();
  await d
    .prepare("UPDATE email_tokens SET used_at = ?, updated_at = ? WHERE id = ?")
    .bind(now(), now(), row.id)
    .run();
  // Resetting a password ends every other session.
  await d.prepare("DELETE FROM sessions WHERE user_id = ?").bind(row.user_id).run();

  await createSession(row.user_id, req.headers.get("user-agent") ?? undefined);
  return redirectTo(next);
}

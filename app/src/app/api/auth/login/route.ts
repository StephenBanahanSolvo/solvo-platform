import { NextRequest } from "next/server";
import { db, now } from "@/lib/db";
import {
  verifyPassword,
  createSession,
  MAX_FAILED,
  LOCK_SECONDS,
} from "@/lib/auth";
import { formError, redirectTo, str, normaliseEmail } from "@/lib/http";
import { UNCLAIMED } from "@/lib/claim";
import { sendSetupEmail } from "@/lib/claim-mail";

export const dynamic = "force-dynamic";

/** One message for every failure: never reveal whether an address exists. */
const GENERIC = "That email address and password do not match.";

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const email = normaliseEmail(form.get("email"));
  const password = str(form.get("password"));

  const d = await db();
  const user = await d
    .prepare(
      "SELECT id, email, name, password_hash, failed_logins, locked_until FROM users WHERE email = ?",
    )
    .bind(email)
    .first<{
      id: string;
      email: string;
      name: string | null;
      password_hash: string;
      failed_logins: number;
      locked_until: number | null;
    }>();

  if (!user) return formError("/login", GENERIC);

  // X-25: made by the office from an enquiry, no password yet. Email the set-up link.
  if (user.password_hash === UNCLAIMED) {
    await sendSetupEmail(user);
    return redirectTo("/login?setup=1");
  }

  if (user.locked_until && user.locked_until > now()) {
    const mins = Math.ceil((user.locked_until - now()) / 60);
    return formError(
      "/login",
      `Too many attempts. Try again in ${mins} minute${mins === 1 ? "" : "s"}, or reset your password.`,
    );
  }

  const ok = await verifyPassword(password, user.password_hash);

  if (!ok) {
    const failed = (user.failed_logins ?? 0) + 1;
    const lock = failed >= MAX_FAILED ? now() + LOCK_SECONDS : null;
    await d
      .prepare(
        "UPDATE users SET failed_logins = ?, locked_until = ?, updated_at = ? WHERE id = ?",
      )
      .bind(failed, lock, now(), user.id)
      .run();
    return formError("/login", GENERIC);
  }

  await d
    .prepare(
      "UPDATE users SET failed_logins = 0, locked_until = NULL, updated_at = ? WHERE id = ?",
    )
    .bind(now(), user.id)
    .run();

  await createSession(user.id, req.headers.get("user-agent") ?? undefined);
  // B-26: everyone signs in to their own side; staff start on the admin side.
  const res = await redirectTo("/dashboard");
  res.headers.append("set-cookie", "solvo_side=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0");
  return res;
}

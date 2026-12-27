import Link from "next/link";
import { db, now } from "@/lib/db";
import { sha256hex } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Confirm your email" };

export default async function VerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;

  if (!token) {
    return (
      <div className="narrow">
        <h1>Confirm your email</h1>
        <div className="msg msg-error" role="alert">
          This link is missing its code. Open the link from the email exactly as
          it was sent.
        </div>
      </div>
    );
  }

  const d = await db();
  const row = await d
    .prepare(
      `SELECT id, user_id, expires_at, used_at FROM email_tokens
        WHERE token_hash = ? AND kind = 'verify'`,
    )
    .bind(await sha256hex(token))
    .first<{
      id: string;
      user_id: string;
      expires_at: number;
      used_at: number | null;
    }>();

  let state: "ok" | "expired" | "unknown" = "unknown";

  if (row && !row.used_at && row.expires_at > now()) {
    await d
      .prepare("UPDATE users SET email_verified_at = ?, updated_at = ? WHERE id = ?")
      .bind(now(), now(), row.user_id)
      .run();
    await d
      .prepare("UPDATE email_tokens SET used_at = ?, updated_at = ? WHERE id = ?")
      .bind(now(), now(), row.id)
      .run();
    state = "ok";
  } else if (row) {
    // Already used counts as confirmed: a second click should not read as failure.
    state = row.used_at ? "ok" : "expired";
  }

  return (
    <div className="narrow">
      <h1>Confirm your email</h1>
      {state === "ok" && (
        <>
          <div className="msg msg-ok" role="status">
            Your email address is confirmed.
          </div>
          <Link className="btn btn-primary" href="/dashboard">
            Go to my dashboard
          </Link>
        </>
      )}
      {state === "expired" && (
        <div className="msg msg-error" role="alert">
          This confirmation link has expired. Sign in and we will send you a new
          one.
        </div>
      )}
      {state === "unknown" && (
        <div className="msg msg-error" role="alert">
          We do not recognise this confirmation link. It may have been replaced
          by a newer email.
        </div>
      )}
    </div>
  );
}

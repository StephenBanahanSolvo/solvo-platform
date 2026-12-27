import { redirect } from "next/navigation";
import Turnstile from "@/components/Turnstile";
import { turnstileSiteKey } from "@/lib/turnstile";
import { currentUser } from "@/lib/auth";
export const dynamic = "force-dynamic";
export const metadata = { title: "Reset your password" };

export default async function ForgotPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string }>;
}) {
  const tsKey = await turnstileSiteKey();
  if (await currentUser()) redirect("/dashboard");
  const { sent } = await searchParams;

  return (
    <div className="narrow">
      <h1>Reset your password</h1>

      {sent ? (
        <div className="msg msg-ok" role="status">
          If that address has a Solvo account, a reset link is on its way. It
          works for one hour.
        </div>
      ) : (
        <>
          <p>
            Enter your email address and we will send you a link to set a new
            password.
          </p>
          <form method="post" action="/api/auth/forgot" className="card">
            <div className="field">
              <label htmlFor="email">Email address</label>
              <input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="email"
              />
            </div>
            <Turnstile siteKey={tsKey} action="forgot" />
            <button className="btn btn-primary" type="submit">
              Send the reset link
            </button>
          </form>
        </>
      )}
    </div>
  );
}

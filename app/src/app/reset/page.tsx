import PasswordInput from "@/components/PasswordInput";
import { safeNext } from "@/lib/claim";

export const dynamic = "force-dynamic";
export const metadata = { title: "Set your password" };

export default async function ResetPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string; setup?: string; next?: string }>;
}) {
  const { token, error, setup, next } = await searchParams;
  // X-25: the same form sets a first password for a client made from an enquiry.
  const title = setup ? "Set up your Solvo account" : "Set a new password";

  if (!token) {
    return (
      <div className="narrow">
        <h1>{title}</h1>
        <div className="msg msg-error" role="alert">
          This link is missing its code. Open the link from the email exactly as
          it was sent.
        </div>
      </div>
    );
  }

  return (
    <div className="narrow">
      <h1>{title}</h1>
      {error && (
        <div className="msg msg-error" role="alert">
          {error}
        </div>
      )}
      <form method="post" action="/api/auth/reset" className="card">
        <input type="hidden" name="token" value={token} />
        {setup && <input type="hidden" name="setup" value="1" />}
        {next && <input type="hidden" name="next" value={safeNext(next)} />}
        {setup && <p>Choose a password for your account. You&apos;ll use it with your email address to sign in from now on.</p>}
        <div className="field">
          <label htmlFor="password">{setup ? "Password" : "New password"}</label>
          <p className="hint">At least 10 characters.</p>
          <PasswordInput id="password" name="password" minLength={10} autoComplete="new-password" />
        </div>
        <div className="field">
          <label htmlFor="password_confirm">{setup ? "Confirm password" : "Confirm new password"}</label>
          <PasswordInput
            id="password_confirm"
            name="password_confirm"
            minLength={10}
            autoComplete="new-password"
            mustMatch="password"
          />
        </div>
        <button className="btn btn-primary" type="submit">
          {setup ? "Save and continue" : "Save my new password"}
        </button>
      </form>
    </div>
  );
}

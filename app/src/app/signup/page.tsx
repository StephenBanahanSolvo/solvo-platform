import Link from "next/link";
import Turnstile from "@/components/Turnstile";
import { turnstileSiteKey } from "@/lib/turnstile";
import PasswordInput from "@/components/PasswordInput";

export const metadata = { title: "Join Solvo" };

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; setup?: string }>;
}) {
  const tsKey = await turnstileSiteKey();
  const { error, setup } = await searchParams;

  return (
    <div className="narrow">
      <h1>Join Solvo</h1>
      {setup && (
        <div className="msg msg-ok" role="status">
          We already have your details from your enquiry. We&apos;ve emailed you a link to set your password: open it on this device to finish. It can take a few minutes to arrive.
        </div>
      )}
      <ol className="steps" aria-label="Progress">
        <li aria-current="step">1. Account</li>
        <li>2. Property</li>
      </ol>
      <p>
        Two short steps, and a free account costs nothing. If you stop
        part-way, sign in again and you carry on where you left off.
      </p>

      {error && (
        <div className="msg msg-error" role="alert">
          {error}
        </div>
      )}

      <form method="post" action="/api/auth/signup" className="card">
        {/* X-23: bot checks, as on the enquiry form (C6-13). */}
        <input type="hidden" name="form_t" value={Math.floor(Date.now() / 1000)} />
        <div className="visually-hidden" aria-hidden="true">
          <label htmlFor="hp_extra">Leave this empty</label>
          <input id="hp_extra" name="hp_extra" type="text" tabIndex={-1} autoComplete="off" defaultValue="" />
        </div>
        <div className="field">
          <label htmlFor="name">Your name</label>
          <input id="name" name="name" type="text" required autoComplete="name" />
        </div>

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


        <div className="field">
          <label htmlFor="password">Password</label>
          <p className="hint">At least 10 characters.</p>
          <PasswordInput id="password" name="password" minLength={10} autoComplete="new-password" />
        </div>

        <div className="field">
          <label htmlFor="password_confirm">Confirm password</label>
          <p className="hint">Type it again, so a slip of the keyboard cannot lock you out.</p>
          <PasswordInput
            id="password_confirm"
            name="password_confirm"
            minLength={10}
            autoComplete="new-password"
            mustMatch="password"
          />
        </div>


        <div className="checkbox">
          <input id="consent" name="consent" type="checkbox" required value="1" />
          <label htmlFor="consent">
            I accept the{" "}
            <a href="/terms" target="_blank" rel="noopener noreferrer">
              terms and conditions
            </a>{" "}
            and agree that Solvo may store my details and the information about my
            home in order to provide the service. See the{" "}
            {/* Opens in a new tab on purpose: navigating away and coming back
                empties everything typed into this form. */}
            <a href="/privacy" target="_blank" rel="noopener noreferrer">
              privacy notice
            </a>
            <span className="hint-inline"> (opens in a new tab)</span>.
          </label>
        </div>

        <Turnstile siteKey={tsKey} action="signup" />
        <button className="btn btn-primary" type="submit">
          Next: your property
        </button>
      </form>

      <p style={{ marginTop: "1rem" }}>
        Already have an account? <Link href="/login">Sign in</Link>.
      </p>
    </div>
  );
}

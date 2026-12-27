import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import Link from "next/link";
import PasswordInput from "@/components/PasswordInput";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; ok?: string; setup?: string }>;
}) {
  if (await currentUser()) redirect("/dashboard");
  const { error, ok, setup } = await searchParams;

  return (
    <div className="narrow">
      <h1>Sign in</h1>
      {setup && (
        <div className="msg msg-ok" role="status">
          We already have your details from your enquiry. We&apos;ve emailed you a link to set your password: open it on this device to finish. It can take a few minutes to arrive.
        </div>
      )}

      {error && (
        <div className="msg msg-error" role="alert">
          {error}
        </div>
      )}
      {ok && (
        <div className="msg msg-ok" role="status">
          {ok}
        </div>
      )}

      <form method="post" action="/api/auth/login" className="card">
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
          <PasswordInput id="password" name="password" autoComplete="current-password" />
        </div>
        <button className="btn btn-primary" type="submit">
          Sign in
        </button>
      </form>

      <p style={{ marginTop: "1rem" }}>
        <Link href="/forgot">I have forgotten my password</Link>
      </p>
      <p>
        No account yet? <Link href="/signup">Create a free Solvo account</Link>.
      </p>
    </div>
  );
}

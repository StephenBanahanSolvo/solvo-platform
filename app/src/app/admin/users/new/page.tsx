import Link from "next/link";
import { requireOfficePage } from "@/lib/authz";

export const dynamic = "force-dynamic";
export const metadata = { title: "Add a client" };

/**
 * A4-17: the office adds a client, a person or a company. It starts as an
 * office-run account (A4-18, BR-59): no emails until it is handed over
 * (A4-19), so the email address is optional for now.
 */
export default async function NewClientPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requireOfficePage();
  const { error } = await searchParams;
  return (
    <div className="stack narrow">
      <Link className="backlink" href="/admin/users">
        <span aria-hidden="true">&larr;</span> Back to people
      </Link>
      <div>
        <h1>Add a client</h1>
        <p className="muted">
          You run this account until you hand it over: the app sends them no emails or notifications until then. You can
          add jobs, properties and documents straight away.
        </p>
      </div>
      {error && <div className="msg msg-error" role="alert">{error}</div>}
      <form method="post" action="/api/admin/clients/create" className="card">
        <fieldset>
          <legend>Who is it?</legend>
          <label className="checkbox">
            <input type="radio" name="kind" value="person" defaultChecked />
            <span>A person</span>
          </label>
          <label className="checkbox">
            <input type="radio" name="kind" value="company" />
            <span>A company</span>
          </label>
        </fieldset>
        <div className="field">
          <label htmlFor="company_name">Company name</label>
          <input id="company_name" name="company_name" autoComplete="organization" maxLength={120} />
          <p className="hint">For a company only.</p>
        </div>
        <div className="field">
          <label htmlFor="name">Name</label>
          <input id="name" name="name" required autoComplete="name" maxLength={120} />
          <p className="hint">The person, or for a company the contact person.</p>
        </div>
        <div className="field">
          <label htmlFor="phone">Phone</label>
          <input id="phone" name="phone" type="tel" autoComplete="tel" maxLength={40} />
        </div>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" name="email" type="email" autoComplete="email" maxLength={200} />
          <p className="hint">Optional until you hand the account over.</p>
        </div>
        <div className="field">
          <label htmlFor="nif">NIF</label>
          <input id="nif" name="nif" inputMode="numeric" maxLength={20} />
          <p className="hint">Optional. Shown on proposals, reports and invoices.</p>
        </div>
        <fieldset>
          <legend>First property</legend>
          <div className="field">
            <label htmlFor="label">Name for the property</label>
            <input id="label" name="label" defaultValue="Home" maxLength={60} />
            <p className="hint">For example Home, Office or the street name.</p>
          </div>
          <div className="field">
            <label htmlFor="address">Address</label>
            <textarea id="address" name="address" rows={2} required maxLength={500} />
          </div>
          <div className="field">
            <label htmlFor="access">Access notes</label>
            <textarea id="access" name="access" rows={2} maxLength={1000} />
            <p className="hint">Keys, parking, alarm, who lets you in.</p>
          </div>
        </fieldset>
        <button className="btn btn-primary" type="submit">Add the client</button>
      </form>
    </div>
  );
}

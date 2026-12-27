import SolvoPlusBenefits from "@/components/SolvoPlusBenefits";
import Fold from "@/components/Fold";
import Link from "next/link";
import { redirect } from "next/navigation";
import LocateMe from "@/components/LocateMe";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { eur, rates, serviceAreaNote, vatNote } from "@/lib/rates";
import { stripeReady } from "@/lib/stripe";

export const dynamic = "force-dynamic";
export const metadata = { title: "Join Solvo" };

// C5-01: two steps are shown. Solvo Plus (internal step 3) is an optional
// page after them and Payment (4) follows only if the client picks it; the
// old Welcome step (5) is now a one-time note on the dashboard (C5-08).
const NAMES = ["Account", "Property"];

/**
 * C5 steps 2-5 (step 1 is /signup). Progress is the user's signup_step, so a
 * client who leaves part-way resumes where they stopped (C5-09). Payment
 * (C5-06) is not connected yet: step 4 says so plainly and tells the office,
 * which activates membership by hand when payment arrives.
 */
export default async function JoinPage({ searchParams }: { searchParams: Promise<{ step?: string; error?: string; outside?: string; welcome?: string }> }) {
  const user = await currentUser();
  if (!user) redirect("/signup");
  const sp = await searchParams;
  const d = await db();
  const me = await d.prepare("SELECT signup_step, phone, nif FROM users WHERE id = ?").bind(user.id).first<{ signup_step: number; phone: string | null; nif: string | null }>();
  const reached = me?.signup_step ?? 5;
  if (reached < 2 || reached >= 5) {
    if (!sp.step) redirect("/dashboard");
  }
  const step = Math.min(5, Math.max(2, Number(sp.step) || reached));
  if (step === 5) redirect("/dashboard?welcome=1");
  // Already a client (sign-up finished): step 3 is the plain Solvo Plus page reached from the dashboard or Account.
  const joined = reached >= 5;
  if (step > reached && reached >= 2) redirect(`/join?step=${reached}`);
  const r = await rates();
  const canPay = await stripeReady();
  const prop = await d
    .prepare("SELECT id, label, address_text, access_notes, lat, lng FROM properties WHERE user_id = ? ORDER BY created_at LIMIT 1")
    .bind(user.id)
    .first<{ id: string; label: string; address_text: string | null; access_notes: string | null; lat: number | null; lng: number | null }>();

  const Steps = (
    <ol className="steps" aria-label="Progress">
      {NAMES.map((n, i) => (
        <li key={n} aria-current={i + 1 === step ? "step" : undefined} className={i + 1 < step ? "done" : undefined}>
          {i + 1}. {n}
        </li>
      ))}
    </ol>
  );

  return (
    <div className="stack narrow">
      <h1>{step === 2 ? "Join Solvo" : step === 4 || joined ? "Solvo Plus" : "Your account is ready"}</h1>
      {step === 2 && Steps}
      {sp.welcome && step === 2 && <div className="msg msg-ok" role="status">Your account is ready. We have emailed you a link to confirm your address.</div>}
      {sp.error && <div className="msg msg-error" role="alert">{sp.error}</div>}

      {step === 2 && (
        <form method="post" action="/api/join" className="card">
          <input type="hidden" name="step" value="2" />
          {sp.outside && (
            <div className="msg msg-info" role="status">
              <strong>We don&apos;t cover your area yet.</strong> That location is about {sp.outside} km from our base; {serviceAreaNote(r).toLowerCase()} If
              the location was wrong, correct it below, or <Link href="/enquire">ask us</Link>.
            </div>
          )}
          <div className="field">
            <label htmlFor="phone">Phone number</label>
            <p className="hint">So we can reach you about a job.</p>
            <input id="phone" name="phone" type="tel" autoComplete="tel" defaultValue={me?.phone ?? ""} />
          </div>
          <div className="field">
            <label htmlFor="nif">NIF (optional)</label>
            <p className="hint">Your Portuguese tax number, if you want it on your receipts. You can add it later under Account.</p>
            <input id="nif" name="nif" type="text" inputMode="numeric" defaultValue={me?.nif ?? ""} />
          </div>
          <LocateMe lat={prop?.lat} lng={prop?.lng} />
          <div className="field">
            <label htmlFor="address">Property address</label>
            <p className="hint">The home you would like us to look after. You can add more properties later.</p>
            <textarea id="address" name="address" rows={3} required defaultValue={prop?.address_text ?? ""} autoComplete="street-address" />
          </div>
          <div className="field">
            <label htmlFor="access">Access details (optional)</label>
            <p className="hint">Keys, pets, parking, gate codes.</p>
            <textarea id="access" name="access" rows={2} defaultValue={prop?.access_notes ?? ""} />
          </div>
          <p className="muted">{serviceAreaNote(r)}</p>
          <button className="btn btn-primary" type="submit">Next</button>
        </form>
      )}

      {step === 3 && !joined && (
        <form method="post" action="/api/join" className="stack">
          <input type="hidden" name="step" value="3" />
          <div className="card">
            <p>
              Your free Solvo account is ready to use: schedule work, follow every job and keep your home&apos;s records in
              one place.
            </p>
            <button className="btn btn-primary" type="submit" name="choice" value="free">Go to my dashboard</button>
          </div>
          {/* C5-05: Solvo Plus is an optional extra, folded away, never the main button. */}
          <Fold title={`Optional: Solvo Plus, ${eur(r.membershipPriceEur)} a month`}>
            <SolvoPlusBenefits
              heading=""
              intro="For people with a lot of work to get done, or several properties, such as landlords. You can add it now or any time later from your dashboard."
            />
            <p className="muted">{vatNote(r)}</p>
            <button className="btn btn-secondary" type="submit" name="choice" value="member">Add Solvo Plus</button>
          </Fold>
          <button className="btn-link" type="submit" name="back" value="1">← Back to your property</button>
        </form>
      )}

      {step === 3 && joined && (
        <form method="post" action="/api/join" className="card">
          <input type="hidden" name="step" value="3" />
          <SolvoPlusBenefits
            heading={`Solvo Plus — ${eur(r.membershipPriceEur)} a month`}
            intro="Solvo Plus is ideal for homeowners with a long list of jobs, or landlords who want to hand over some or all of their maintenance."
          />
          <p className="muted">{vatNote(r)}</p>
          <div className="btn-row choice-row">
            <button className="btn btn-primary" type="submit" name="choice" value="member">Join Solvo Plus</button>
            <Link className="btn btn-secondary" href="/dashboard">Back to my dashboard</Link>
          </div>
        </form>
      )}

      {step === 4 && canPay && (
        <form method="post" action="/api/stripe/checkout" className="card">
          <input type="hidden" name="step" value="4" />
          <input type="hidden" name="kind" value="membership" />
          <input type="hidden" name="from" value="join" />
          <h2>Payment</h2>
          <p>
            Solvo Plus is {eur(r.membershipPriceEur)} a month, taken automatically by SEPA direct debit from your bank account,
            or by card if you prefer. Continue to Stripe&apos;s secure page to set it up; Solvo never sees your bank or card details.
          </p>
          <p>
            <strong>Your Solvo Plus account, and its {eur(r.membershipCreditEur)} of credit, start as soon as you pay.</strong> You can
            cancel Solvo Plus any time from Account and settings; it then runs to the end of the month you have paid for.
          </p>
          <p className="hint">By continuing you accept our <a href="/terms" target="_blank" rel="noopener noreferrer">terms and conditions</a>.</p>
          <div className="btn-row">
            <button className="btn btn-secondary" type="submit" name="back" value="1" formAction="/api/join">Back</button>
            <button className="btn btn-primary" type="submit">Continue to payment</button>
          </div>
        </form>
      )}

      {step === 4 && !canPay && (
        <form method="post" action="/api/join" className="card">
          <input type="hidden" name="step" value="4" />
          <h2>Payment</h2>
          <p>
            Paying by card or direct debit on this site is not switched on yet. When you continue, we let Solvo know, and Steve
            will be in touch to arrange your first payment of {eur(r.membershipPriceEur)}. Solvo Plus — and its credit —
            starts when that payment arrives.
          </p>
          <p className="muted">Until then you can still ask for work at Solvo Free rates.</p>
          <div className="btn-row">
            <button className="btn btn-secondary" type="submit" name="back" value="1">Back</button>
            <button className="btn btn-primary" type="submit">Continue</button>
          </div>
        </form>
      )}

    </div>
  );
}

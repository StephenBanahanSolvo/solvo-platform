import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { formatDay } from "@/lib/availability";
import { waiverAllowance, waiversLeft } from "@/lib/callout";
import { addMonths } from "@/lib/credit-core";
import { creditState } from "@/lib/credit";
import { db, now } from "@/lib/db";
import { eur, eurExact, rates } from "@/lib/rates";
import { stripeReady } from "@/lib/stripe";
import PasswordInput from "@/components/PasswordInput";
import Fold from "@/components/Fold";

export const dynamic = "force-dynamic";
export const metadata = { title: "Account and settings" };

/** C13: membership card, properties, notifications, privacy, password, cancel. */
export default async function AccountPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; open?: string }> }) {
  const user = await currentUser();
  if (!user) redirect("/login");
  const { ok, error, open } = await searchParams;
  const d = await db();
  const [r, me, props] = await Promise.all([
    rates(),
    d
      .prepare("SELECT member_since, email_notifications, deletion_requested_at, membership_source, stripe_sub_status, membership_ends_at, stripe_customer_id, phone, nif FROM users WHERE id = ?")
      .bind(user.id)
      .first<{ member_since: number | null; email_notifications: number; deletion_requested_at: number | null; membership_source: string | null; stripe_sub_status: string | null; membership_ends_at: number | null; stripe_customer_id: string | null; phone: string | null; nif: string | null }>(),
    d.prepare("SELECT id, label, address_text, access_notes FROM properties WHERE user_id = ? ORDER BY created_at").bind(user.id).all<{ id: string; label: string; address_text: string | null; access_notes: string | null }>(),
  ]);
  const credit = user.is_member ? await creditState(user.id) : null;
  const left = user.is_member ? await waiversLeft(user.id, now()) : 0;
  const allowance = await waiverAllowance();
  const viaStripe = !!user.is_member && me?.membership_source === "stripe";
  const minEnd = !viaStripe && me?.member_since ? addMonths(me.member_since, r.minimumTermMonths) : null;
  const canPay = await stripeReady();

  return (
    <div className="stack">
      <h1>Account and settings</h1>
      {ok && <div className="msg msg-ok" role="status">{ok}</div>}
      {error && <div className="msg msg-error" role="alert">{error}</div>}

      <section className="card" aria-labelledby="m-h">
        <h2 id="m-h">Your plan</h2>
        {user.is_member ? (
          <dl className="kv">
            <dt>Plan</dt>
            <dd>Solvo Plus, {eur(r.membershipPriceEur)} a month</dd>
            <dt>Status</dt>
            <dd>Active{me?.member_since ? ` since ${formatDay(me.member_since)}` : ""}</dd>
            <dt>Credit</dt>
            <dd>
              {eurExact(credit?.available ?? 0)}
              {credit?.nextExpiry ? ` (${eurExact(credit.nextExpiry.amount)} expires ${formatDay(credit.nextExpiry.at)})` : ""}
            </dd>
            <dt>Free call-outs</dt>
            <dd>{left} of {allowance} left this month</dd>
            <dt>Payments</dt>
            <dd>
              {viaStripe
                ? me?.membership_ends_at
                  ? `Cancelled: no further payments. Solvo Plus ends on ${formatDay(me.membership_ends_at)}.`
                  : me?.stripe_sub_status === "past_due"
                    ? "The last monthly payment failed. Stripe will try again; check your card or bank account under Manage payment."
                    : `${eur(r.membershipPriceEur)} a month, paid automatically.`
                : "Arranged directly with Solvo."}
            </dd>
          </dl>
        ) : user.membership_requested_at && !canPay ? (
          <p>
            You have asked to join. Solvo will be in touch about your first payment of {eur(r.membershipPriceEur)}; Solvo
            Plus and its credit start when it arrives.
          </p>
        ) : user.membership_requested_at ? (
          <form method="post" action="/api/stripe/checkout" className="stack">
            <input type="hidden" name="kind" value="membership" />
            <input type="hidden" name="from" value="account" />
            <p>
              You have asked to join. Set up your monthly payment of {eur(r.membershipPriceEur)} by direct debit or card, and Solvo
              Plus and its credit start straight away.
            </p>
            <p className="hint">By continuing you accept our <a href="/terms" target="_blank" rel="noopener noreferrer">terms and conditions</a>.</p>
            <button className="btn btn-primary" type="submit">Set up payment</button>
          </form>
        ) : (
          <>
            <p>
              You are on Solvo Free. Solvo Plus gives you {eur(r.membershipCreditEur)} of work credit a month, lower rates and
              {allowance} free call-outs a month (valued {eur(r.calloutNonMember)} each), for {eur(r.membershipPriceEur)} a month.
            </p>
            <Link className="btn btn-primary" href="/join?step=3">Join Solvo Plus</Link>
          </>
        )}
      </section>

      <section className="card stack" aria-labelledby="p-h">
        <h2 id="p-h">Properties</h2>
        {(props.results ?? []).map((p) => (
          <form key={p.id} method="post" action="/api/account" className="stack" style={{ borderBottom: "1px solid var(--border)", paddingBottom: "1rem" }}>
            <input type="hidden" name="action" value="property_save" />
            <input type="hidden" name="property_id" value={p.id} />
            <div className="field">
              <label htmlFor={`l-${p.id}`}>Name</label>
              <input id={`l-${p.id}`} name="label" type="text" defaultValue={p.label} />
            </div>
            <div className="field">
              <label htmlFor={`a-${p.id}`}>Address</label>
              <textarea id={`a-${p.id}`} name="address" rows={2} defaultValue={p.address_text ?? ""} />
            </div>
            <div className="field">
              <label htmlFor={`x-${p.id}`}>Default access details (keys, pets, parking)</label>
              <textarea id={`x-${p.id}`} name="access" rows={2} defaultValue={p.access_notes ?? ""} />
            </div>
            <div className="btn-row">
              <button className="btn btn-secondary" type="submit">Save</button>
              <Link href="/house">House profile and photos</Link>
            </div>
          </form>
        ))}
        <details>
          <summary style={{ cursor: "pointer", minHeight: 44, display: "flex", alignItems: "center" }}>+ Add a property</summary>
          <form method="post" action="/api/account" className="stack">
            <input type="hidden" name="action" value="property_add" />
            <div className="field">
              <label htmlFor="np-l">Name</label>
              <input id="np-l" name="label" type="text" placeholder="e.g. Beach flat" />
            </div>
            <div className="field">
              <label htmlFor="np-a">Address</label>
              <textarea id="np-a" name="address" rows={2} required />
            </div>
            <div className="field">
              <label htmlFor="np-x">Access details</label>
              <textarea id="np-x" name="access" rows={2} />
            </div>
            <button className="btn btn-secondary" type="submit">Add property</button>
          </form>
        </details>
      </section>

      <form method="post" action="/api/account" className="card" aria-labelledby="c-h">
        <h2 id="c-h">Contact and tax details</h2>
        <input type="hidden" name="action" value="contact" />
        <div className="field">
          <label htmlFor="c-phone">Phone number</label>
          <input id="c-phone" name="phone" type="tel" autoComplete="tel" defaultValue={me?.phone ?? ""} />
        </div>
        <div className="field">
          <label htmlFor="c-nif">NIF (optional)</label>
          <p className="hint">Your Portuguese tax number, if you want it on your receipts.</p>
          <input id="c-nif" name="nif" type="text" inputMode="numeric" defaultValue={me?.nif ?? ""} />
        </div>
        <button className="btn btn-secondary" type="submit">Save</button>
      </form>

      <form method="post" action="/api/account" className="card" aria-labelledby="n-h">
        <h2 id="n-h">Notifications</h2>
        <input type="hidden" name="action" value="notifications" />
        <label className="checkbox">
          <input type="checkbox" name="email" value="1" defaultChecked={me?.email_notifications !== 0} />
          <span>Email me about proposals, bookings, reports and reminders. (Everything also appears under Notifications here.)</span>
        </label>
        <button className="btn btn-secondary" type="submit">Save</button>
      </form>

      <Fold title="Privacy and your data" open={open === "deletion"}>
        <p>
          <a className="btn btn-secondary" href="/account/export">Download my data</a>
        </p>
        {me?.deletion_requested_at ? (
          <p className="muted">You asked us to delete your data on {formatDay(me.deletion_requested_at)}. We will confirm by email.</p>
        ) : (
          <form method="post" action="/api/account">
            <input type="hidden" name="action" value="deletion" />
            <p className="muted">
              We delete your personal details and photos. Records of work done and payments are kept as the law requires.
            </p>
            <button className="btn btn-secondary" type="submit">Ask Solvo to delete my data</button>
          </form>
        )}
        <p className="muted"><Link href="/privacy">How we use your data</Link></p>
      </Fold>

      <Fold title="Password" open={open === "password"}>
      <form method="post" action="/api/account">
        <input type="hidden" name="action" value="password" />
        <div className="field">
          <label htmlFor="current">Current password</label>
          <PasswordInput id="current" name="current" autoComplete="current-password" />
        </div>
        <div className="field">
          <label htmlFor="next">New password (at least 10 characters)</label>
          <PasswordInput id="next" name="next" autoComplete="new-password" minLength={10} />
        </div>
        <div className="field">
          <label htmlFor="next_confirm">Confirm new password</label>
          <PasswordInput id="next_confirm" name="next_confirm" autoComplete="new-password" minLength={10} mustMatch="next" />
        </div>
        <div className="btn-row">
          <button className="btn btn-secondary" type="submit">Change password</button>
        </div>
      </form>
      </Fold>
      <form action="/api/auth/logout" method="post">
        <button className="btn btn-secondary" type="submit">Sign out</button>
      </form>

      {me?.stripe_customer_id && (
        <form method="post" action="/api/stripe/portal" className="card" aria-labelledby="pay-h">
          <h2 id="pay-h">Manage payment</h2>
          <p>Change your card or bank account and see your past Solvo Plus payments, on Stripe&apos;s secure page.</p>
          <button className="btn btn-secondary" type="submit">Manage payment</button>
        </form>
      )}

      {viaStripe && me?.membership_ends_at ? (
        <form method="post" action="/api/account" className="card" aria-labelledby="c-h">
          <h2 id="c-h">Solvo Plus ending</h2>
          <input type="hidden" name="action" value="keep_membership" />
          <p>
            You have cancelled. Solvo Plus, its rates and your credit last until {formatDay(me.membership_ends_at)}; then any
            unused credit is forfeited.
          </p>
          <button className="btn btn-primary" type="submit">Keep Solvo Plus</button>
        </form>
      ) : viaStripe ? (
        <Fold title="Cancel Solvo Plus" open={open === "cancel_membership"}>
        <form method="post" action="/api/account" className="stack">
          <input type="hidden" name="action" value="cancel_membership" />
          <p>
            No further payments are taken. Solvo Plus continues until the end of the month you have paid for.{" "}
            <strong>
              Unused credit is forfeited when it ends, with no refund
              {credit?.available ? ` (you have ${eurExact(credit.available)} now)` : ""}.
            </strong>{" "}
            Booked jobs stay booked, at Solvo Free rates after that.
          </p>
          <label className="checkbox">
            <input type="checkbox" name="confirm" value="1" required />
            <span>I understand, cancel Solvo Plus</span>
          </label>
          <button className="btn btn-danger" type="submit">Cancel Solvo Plus</button>
        </form>
        </Fold>
      ) : user.is_member ? (
        <Fold title="Cancel Solvo Plus" open={open === "cancel_membership"}>
        <form method="post" action="/api/account" className="stack">
          <input type="hidden" name="action" value="cancel_membership" />
          {minEnd && minEnd > now() ? (
            <p>The minimum term is {r.minimumTermMonths} month{r.minimumTermMonths === 1 ? "" : "s"}. You can cancel from {formatDay(minEnd)}.</p>
          ) : (
            <>
              <p>
                <strong>
                  Unused credit is forfeited when Solvo Plus ends, with no refund
                  {credit?.available ? ` — you would lose ${eurExact(credit.available)}` : ""}.
                </strong>{" "}
                Booked jobs stay booked, at Solvo Free rates from now on.
              </p>
              <label className="checkbox">
                <input type="checkbox" name="confirm" value="1" required />
                <span>I understand, cancel Solvo Plus</span>
              </label>
              <button className="btn btn-danger" type="submit">Cancel Solvo Plus</button>
            </>
          )}
        </form>
        </Fold>
      ) : null}
    </div>
  );
}

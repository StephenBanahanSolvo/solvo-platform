import Fold from "@/components/Fold";
import { formatDay } from "@/lib/availability";
import { creditState, entries } from "@/lib/credit";
import { CHARGE_WORDS, type ChargeKind } from "@/lib/charges";
import { db, setting } from "@/lib/db";
import { eurExact } from "@/lib/rates";

const KIND_WORDS: Record<string, string> = {
  topup: "Monthly credit",
  deduction: "Used",
  expiry: "Expired",
  forfeit: "Forfeited (Solvo Plus ended)",
  adjustment: "Adjustment",
};

/**
 * A4-05 credit ledger, A4-10 rate overrides and internal notes, and the
 * client's charges — on the client record. Shown only to staff who may see
 * money (canSeeFinances); the page decides that, not this component.
 */
export default async function ClientMoney({ userId, here, open }: { userId: string; here: string; open?: string }) {
  const d = await db();
  const [state, rows, monthly, rates, notes, charges] = await Promise.all([
    creditState(userId),
    entries(userId),
    setting<number>("membership_credit_eur", 30),
    d.prepare("SELECT pricing, rate_eur, note FROM client_rates WHERE user_id = ?").bind(userId).all<{ pricing: string; rate_eur: number; note: string | null }>(),
    d.prepare("SELECT internal_notes FROM users WHERE id = ?").bind(userId).first<{ internal_notes: string | null }>(),
    d
      .prepare("SELECT c.*, j.name AS job_name FROM charges c LEFT JOIN jobs j ON j.id = c.job_id WHERE c.user_id = ? ORDER BY c.created_at DESC")
      .bind(userId)
      .all<{ id: string; kind: ChargeKind; amount_eur: number; from_credit_eur: number; due_eur: number; status: string; job_name: string | null; job_id: string | null; created_at: number }>(),
  ]);
  const override = (k: string) => (rates.results ?? []).find((r) => r.pricing === k);

  return (
    <>
      <Fold title="Credit" id="credit" open={open === "credit"}>
        <p>
          <strong style={{ fontSize: "1.4rem" }}>{eurExact(state.available)}</strong> available
          {state.nextExpiry ? (
            <span className="muted">
              {" "}
              · {eurExact(state.nextExpiry.amount)} expires {formatDay(state.nextExpiry.at)}
            </span>
          ) : null}
        </p>
        <div className="grid">
          <form method="post" action="/api/admin/credit">
            <input type="hidden" name="user_id" value={userId} />
            <input type="hidden" name="action" value="topup" />
            <input type="hidden" name="return_to" value={`${here}?open=credit`} />
            <div className="field">
              <label htmlFor="topup-amount">Record a Solvo Plus payment (outside Stripe)</label>
              <p className="hint">Adds this month&apos;s included credit. Until card payments are connected, record each payment here when it arrives.</p>
              <input id="topup-amount" name="amount" type="number" step="0.01" min="0" defaultValue={monthly} />
            </div>
            <button className="btn btn-secondary" type="submit">Add credit</button>
          </form>
          <form method="post" action="/api/admin/credit">
            <input type="hidden" name="user_id" value={userId} />
            <input type="hidden" name="action" value="adjust" />
            <input type="hidden" name="return_to" value={`${here}?open=credit`} />
            <div className="field">
              <label htmlFor="adj-amount">Adjust by (€, use − to remove)</label>
              <input id="adj-amount" name="amount" type="number" step="0.01" required />
            </div>
            <div className="field">
              <label htmlFor="adj-reason">Reason (required)</label>
              <input id="adj-reason" name="reason" type="text" required />
            </div>
            <button className="btn btn-secondary" type="submit">Adjust credit</button>
          </form>
        </div>
        {rows.length > 0 && (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">What</th>
                  <th scope="col" className="num">Amount</th>
                  <th scope="col">Expires</th>
                </tr>
              </thead>
              <tbody>
                {[...rows].reverse().map((r) => (
                  <tr key={r.id}>
                    <td>{formatDay(r.created_at)}</td>
                    <td>
                      {KIND_WORDS[r.kind] ?? r.kind}
                      {r.reason ? <div className="muted">{r.reason}</div> : null}
                    </td>
                    <td className="num">{r.amount_eur > 0 ? "+" : "−"}{eurExact(Math.abs(r.amount_eur))}</td>
                    <td>{r.expires_at ? formatDay(r.expires_at) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Fold>

      {(charges.results ?? []).length > 0 && (
        <Fold title="Charges" count={(charges.results ?? []).length} open={(charges.results ?? []).some((c) => c.status === "due" && c.due_eur > 0)}>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Charge</th>
                  <th scope="col" className="num">Amount</th>
                  <th scope="col">State</th>
                </tr>
              </thead>
              <tbody>
                {(charges.results ?? []).map((c) => (
                  <tr key={c.id}>
                    <td>{formatDay(c.created_at)}</td>
                    <td>
                      {CHARGE_WORDS[c.kind]}
                      {c.job_name ? <div className="muted mono">{c.job_name}</div> : null}
                    </td>
                    <td className="num">{eurExact(c.amount_eur)}</td>
                    <td>
                      {c.status === "free" ? "Free (yearly allowance)" : c.status === "due" ? `${eurExact(c.due_eur)} to collect` : c.status === "settled" ? "Paid from credit" : c.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Fold>
      )}

      <Fold title="Rates and notes for this client" id="notes" open={open === "notes"}>
        <form method="post" action="/api/admin/clients/terms" className="stack">
          <input type="hidden" name="user_id" value={userId} />
          <input type="hidden" name="return_to" value={`${here}?open=notes#notes`} />
          <div className="inline-fields">
            <div className="field">
              <label htmlFor="rate-handyman">Handyman rate override (€/h)</label>
              <input id="rate-handyman" name="rate_handyman" type="number" step="0.01" min="0" defaultValue={override("handyman")?.rate_eur ?? ""} placeholder="Standard" />
            </div>
            <div className="field">
              <label htmlFor="rate-trade">Plumbing/electrical override (€/h)</label>
              <input id="rate-trade" name="rate_trade" type="number" step="0.01" min="0" defaultValue={override("trade")?.rate_eur ?? ""} placeholder="Standard" />
            </div>
          </div>
          <p className="hint muted">Leave blank for the standard rate. An override replaces the Solvo Plus or Solvo Free rate, e.g. a legacy €25/h handyman rate.</p>
          <div className="field">
            <label htmlFor="internal-notes">Internal notes (never shown to the client)</label>
            <textarea id="internal-notes" name="internal_notes" rows={3} defaultValue={notes?.internal_notes ?? ""} />
          </div>
          <button className="btn btn-secondary" type="submit">Save rates and notes</button>
        </form>
      </Fold>
    </>
  );
}

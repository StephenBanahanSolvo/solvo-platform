import Fold from "@/components/Fold";
import { CHARGE_WORDS, type ChargeKind } from "@/lib/charges";
import { formatDay } from "@/lib/availability";
import { db } from "@/lib/db";
import { eurExact } from "@/lib/rates";

type Charge = { id: string; kind: ChargeKind; amount_eur: number; from_credit_eur: number; due_eur: number; status: string; reason: string | null; created_at: number };

function state(c: Charge): string {
  switch (c.status) {
    case "free":
      return "No charge — the free late change for this year";
    case "settled":
      return `Paid from credit (${eurExact(c.from_credit_eur)})`;
    case "due":
      return `${eurExact(c.due_eur)} to pay${c.from_credit_eur ? ` (${eurExact(c.from_credit_eur)} already taken from credit)` : ""}`;
    case "collected":
      return "Paid";
    case "waived":
      return `Waived${c.reason ? `: ${c.reason}` : ""}`;
    default:
      return c.status;
  }
}

/** Charges on one job (BR-25..BR-30): Pay now for the client (C14-14), waive and collect for the office. */
export default async function JobCharges({ jobId, office = false, canMoney = false, canPay = false }: { jobId: string; office?: boolean; canMoney?: boolean; canPay?: boolean }) {
  const d = await db();
  const { results } = await d.prepare("SELECT * FROM charges WHERE job_id = ? ORDER BY created_at").bind(jobId).all<Charge>();
  const list = results ?? [];
  if (!list.length) return null;
  const body = (
      <ul className="stack" style={{ listStyle: "none", padding: 0 }}>
        {list.map((c) => (
          <li key={c.id}>
            <strong>{CHARGE_WORDS[c.kind]}</strong> · {eurExact(c.amount_eur)} · {formatDay(c.created_at)}
            <div className="muted">{state(c)}</div>
            {!office && canPay && c.status === "due" && c.due_eur > 0 && (
              <form method="post" action="/api/stripe/checkout" style={{ marginTop: "0.5rem" }}>
                <input type="hidden" name="kind" value="charge" />
                <input type="hidden" name="charge_id" value={c.id} />
                <button className="btn btn-primary" type="submit">Pay now {eurExact(c.due_eur)}</button>
              </form>
            )}
            {office && canMoney && ["due", "settled", "collected"].includes(c.status) && (
              <div className="inline-fields" style={{ marginTop: "0.5rem" }}>
                <form method="post" action={`/api/admin/jobs/${jobId}/charges`} className="inline-fields">
                  <input type="hidden" name="action" value="waive" />
                  <input type="hidden" name="charge_id" value={c.id} />
                  <div className="field">
                    <label htmlFor={`waive-${c.id}`}>Reason to waive</label>
                    <input id={`waive-${c.id}`} name="reason" type="text" required />
                  </div>
                  <button className="btn btn-secondary" type="submit">Waive</button>
                </form>
                {c.status === "due" && (
                  <form method="post" action={`/api/admin/jobs/${jobId}/charges`}>
                    <input type="hidden" name="action" value="collected" />
                    <input type="hidden" name="charge_id" value={c.id} />
                    <button className="btn btn-secondary" type="submit">Mark as paid</button>
                  </form>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
  );
  // X-21: the office sees charges folded unless one is still owed; the client's
  // view never folds, because it can hold money owed.
  if (office) {
    const owed = list.some((c) => c.status === "due" && c.due_eur > 0);
    return (
      <Fold title="Charges" id="charges" count={list.length} open={owed}>
        {body}
      </Fold>
    );
  }
  return (
    <section className="card" id="charges">
      <h2>Charges</h2>
      {body}
    </section>
  );
}

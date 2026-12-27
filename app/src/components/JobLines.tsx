import { eurExact, lineAmount } from "@/lib/rates";
import type { JobFull } from "@/lib/jobview";

/**
 * A job's priced lines for the client (C14, C14-12), with the A2-13 wording
 * for how each line is priced. Shared by the job page and the job report.
 */
export default function Lines({ full, actual = false, credit = null }: { full: JobFull; actual?: boolean; credit?: number | null }) {
  if (!full.lines.length) return null;
  // A2-29: a job paid in advance has one agreed price; the lines show the work, not prices.
  if (full.job.prepaid_eur != null) {
    const work = full.lines.filter((l) => l.type_key !== "callout");
    return (
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Work</th>
              <th scope="col" className="num">Time</th>
            </tr>
          </thead>
          <tbody>
            {work.map((l) => (
              <tr key={l.id}>
                <td>
                  {l.type_label}
                  {l.description ? <div className="muted">{l.description}</div> : null}
                </td>
                <td className="num">{l.mode === "hours" ? hoursText(actual ? l.actual_hours ?? l.hours : l.hours) : "Agreed"}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Paid in advance{full.job.prepaid_method ? ` (${full.job.prepaid_method})` : ""}</th>
              <td className="num"><strong>{eurExact(full.job.prepaid_eur)}</strong></td>
            </tr>
          </tfoot>
        </table>
      </div>
    );
  }
  // A2-17: before the work, the estimate includes Steve's estimated materials.
  const mat = !actual && full.job.materials_estimate_eur ? full.job.materials_estimate_eur : 0;
  const total = full.lines.reduce((s, l) => s + lineAmount(l, actual), 0) + mat;
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">Work</th>
            <th scope="col" className="num">How it is priced</th>
            <th scope="col" className="num">Amount</th>
          </tr>
        </thead>
        <tbody>
          {full.lines.map((l) => (
            <tr key={l.id}>
              <td>
                {l.type_label}
                {l.description ? <div className="muted">{l.description}</div> : null}
              </td>
              <td className="num">
                {/* A2-13: say which basis each line is on. */}
                {l.type_key === "callout"
                  ? l.quote_eur ? "Call-out" : "Free"
                  : l.mode === "quote"
                    ? "Fixed price"
                    : actual
                      ? `${hoursText(l.actual_hours ?? l.hours)} at ${eurExact(l.rate_eur ?? 0)} an hour`
                      : `Estimate: ${hoursText(l.hours)} at ${eurExact(l.rate_eur ?? 0)} an hour, billed on actual time`}
              </td>
              <td className="num">{eurExact(lineAmount(l, actual))}</td>
            </tr>
          ))}
          {mat > 0 && (
            <tr>
              <td>
                Materials
                <div className="muted">Estimated. You pay for the materials actually used, shown on the bill.</div>
              </td>
              <td className="num">Estimate</td>
              <td className="num">{eurExact(mat)}</td>
            </tr>
          )}
        </tbody>
        <tfoot>
          {/* A2-19: before release, the credit the client chose to use, as an estimate. */}
          {!actual && credit !== null && credit > 0 ? (
            <>
              <tr>
                <th scope="row" colSpan={2}>Estimated total</th>
                <td className="num">{eurExact(total)}</td>
              </tr>
              <tr>
                <th scope="row" colSpan={2}>
                  Solvo Plus credit (estimated)
                  {credit > total ? <div className="muted">{eurExact(credit - total)} of your credit is left over.</div> : null}
                </th>
                <td className="num">−{eurExact(Math.min(credit, total))}</td>
              </tr>
              <tr>
                <th scope="row" colSpan={2}>Estimated to pay</th>
                <td className="num"><strong>{eurExact(Math.max(0, total - credit))}</strong></td>
              </tr>
            </>
          ) : (
            <tr>
              <th scope="row" colSpan={2}>{actual ? "Work total" : "Estimated total"}</th>
              <td className="num"><strong>{eurExact(total)}</strong></td>
            </tr>
          )}
        </tfoot>
      </table>
    </div>
  );
}

function hoursText(h: number | null): string {
  const n = h ?? 0;
  return `${n} hour${n === 1 ? "" : "s"}`;
}

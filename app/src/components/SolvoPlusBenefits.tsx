import { waiverAllowance } from "@/lib/callout";
import { eur, rates } from "@/lib/rates";

/**
 * C4-06, C5-04: the Solvo Plus benefits, one version shared by the About page
 * and step 3 of joining (Steve, 8 Dec 2026). Every figure is read from settings.
 */
export default async function SolvoPlusBenefits({ heading = "Solvo Plus benefits", headingStyle, intro }: { heading?: string; headingStyle?: React.CSSProperties; intro?: string }) {
  const [r, waivers] = await Promise.all([rates(), waiverAllowance()]);
  return (
    <>
      {heading && <h2 style={headingStyle}>{heading}</h2>}
      {intro && <p>{intro}</p>}
      <p>Your {eur(r.membershipPriceEur)} a month gets you:</p>
      <ul className="benefits">
        <li>{eur(r.membershipCreditEur)} of work credit each month, building up over {r.creditRolloverMonths} months</li>
        <li>{waivers} free call-outs a month on scheduled visits (valued {eur(r.calloutNonMember)} each)</li>
        <li>
          Member prices: handyman work {eur(r.handymanMember)} an hour instead of {eur(r.handymanNonMember)}, plumbing and
          electrical {eur(r.tradeMember)} instead of {eur(r.tradeNonMember)}, and {r.serviceMemberDiscountPct}% off services
        </li>
      </ul>
      <p className="muted" style={{ marginBottom: 0, fontSize: "0.9rem" }}>
        {r.minimumTermMonths}-month minimum, then cancel any time.
      </p>
    </>
  );
}

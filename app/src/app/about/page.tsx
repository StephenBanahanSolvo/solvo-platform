import Link from "next/link";
import SolvoPlusBenefits from "@/components/SolvoPlusBenefits";
import { ABOUT } from "@/content/about";
import { setting } from "@/lib/db";
import { PROJECT_ONLY_WORK } from "@/content/about";
import { waiverAllowance } from "@/lib/callout";
import { eur, perHour, rates, serviceAreaNote, vatNote } from "@/lib/rates";

export const dynamic = "force-dynamic";
export const metadata = { title: "About and rates" };

/** C4: the page where visitors decide — and it ends with a next step (C4-10). All figures from settings (C4-11). */
export default async function AboutPage() {
  const r = await rates();
  const outOfScope = await setting<string>("out_of_scope", "");
  const projectOnly = PROJECT_ONLY_WORK;
  const waivers = await waiverAllowance();
  return (
    <div className="stack">
      <section>
        <h1>{ABOUT.tagline}</h1>
      </section>

      {/* C4-02: who we are. */}
      <section style={{ maxWidth: "65ch" }}>
        <h2>Who we are</h2>
        {ABOUT.whoWeAre.map((p) => (
          <p key={p.slice(0, 20)} style={{ fontSize: "1.05rem" }}>{p}</p>
        ))}
        <h3 style={{ marginTop: "1.2rem" }}>Example work</h3>
        <ul className="benefits benefits-cols">
          {ABOUT.exampleWork.map((w) => <li key={w}>{w}</li>)}
        </ul>
      </section>

      {/* C4-03: core principles. */}
      <section>
        <h2>Core principles</h2>
        <div className="grid">
          {ABOUT.values.map((v) => (
            <div className="card principle" key={v.title}>
              <h3>{v.title}</h3>
              <p className="principle-lead">{v.lead}</p>
              <p className="muted" style={{ marginBottom: 0 }}>{v.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2>How it works</h2>
        <ol className="grid" style={{ listStyle: "none", padding: 0 }}>
          {ABOUT.steps.map((s, i) => (
            <li className="card" key={s.title}>
              <h3>{i + 1}. {s.title}</h3>
              <p className="muted" style={{ marginBottom: 0 }}>{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="card">
        <h2>Rates</h2>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Service</th>
                <th scope="col">Solvo Plus</th>
                <th scope="col">Solvo Free</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>Monthly price</td><td>{eur(r.membershipPriceEur)} a month</td><td>Free</td></tr>
              <tr><td>Handyman (assembly, repairs, small installs)</td><td>{perHour(r.handymanMember)}</td><td>{perHour(r.handymanNonMember)}</td></tr>
              <tr><td>Plumbing and electrical</td><td>{perHour(r.tradeMember)}</td><td>{perHour(r.tradeNonMember)}</td></tr>
              <tr><td>Tiling and carpentry</td><td colSpan={2}>Quoted for each job</td></tr>
              <tr><td>Scheduled call-out</td><td>{waivers} free a month</td><td>{eur(r.calloutNonMember)}</td></tr>
              <tr><td>Emergency</td><td colSpan={2}>{eur(r.emergencyCallout)} call-out plus {perHour(r.emergencyHourly)}{r.emergencyOpenToAll ? ", for everyone" : ", for Solvo Plus members"}</td></tr>
            </tbody>
          </table>
        </div>
        <p className="muted" style={{ marginBottom: 0 }}>{vatNote(r)}</p>
      </section>

      <section className="grid">
        <div className="card">
          {/* C4-06: Solvo Plus benefits, shared with joining step 3. */}
          <SolvoPlusBenefits headingStyle={{ fontSize: "1.05rem" }} />
        </div>
        <div className="card">
          <h2 style={{ fontSize: "1.05rem" }}>Emergencies</h2>
          <p style={{ marginBottom: 0 }}>
            For {r.emergencyDefinition}. Solvo Plus members get priority, with a {r.emergencyResponseHours}-hour response target — a target, not
            a guarantee. Emergency work has no discount or free call-out.
          </p>
        </div>
        <div className="card">
          {/* C4-06 */}
          <h2 style={{ fontSize: "1.05rem" }}>Work we don&apos;t do</h2>
          <p>{outOfScope}.</p>
          <p className="muted" style={{ marginBottom: 0 }}>{projectOnly}.</p>
        </div>
        <div className="card">
          <h2 style={{ fontSize: "1.05rem" }}>Where we work</h2>
          <p style={{ marginBottom: 0 }}>{serviceAreaNote(r)}</p>
        </div>
      </section>

      <div className="btn-row">
        <Link className="btn btn-primary" href="/signup">Create a free Solvo account</Link>
        <Link className="btn btn-secondary" href="/enquire">Tell me what needs doing</Link>
      </div>
    </div>
  );
}

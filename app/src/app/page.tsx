import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { eur, rates, serviceAreaNote, vatNote } from "@/lib/rates";
import { formatPhone } from "@/lib/phone";
import { waiverAllowance } from "@/lib/callout";
import LandingStickyCta from "@/components/LandingStickyCta";
import { setting } from "@/lib/db";
import type { Metadata } from "next";

// C1-09: the preview a shared link shows in WhatsApp and on social media.
export const metadata: Metadata = {
  title: "Solvo Home Services · Home maintenance, engineered.",
  description:
    "Home maintenance and improvement around Ericeira. Booked work done on time, the root cause found and fixed, and a written report of what was done and why.",
  openGraph: {
    type: "website",
    siteName: "Solvo Home Services",
    title: "Solvo Home Services · Home maintenance, engineered.",
    description:
      "Home maintenance and improvement around Ericeira, with a written report of every job.",
    url: "https://solvohome.com/",
    locale: "en_GB",
    images: [{ url: "https://solvohome.com/landing/og-terrace.jpg", width: 1200, height: 630, alt: "A terrace being tiled, with the sea beyond" }],
  },
  twitter: { card: "summary_large_image" },
};

// C1-04: fixed photos shipped with the app; changing one needs a deploy.
const RECENT_WORK = [
  { src: "/landing/kitchen-install.jpg", w: 1000, h: 920, alt: "Outdoor kitchen units with sink and grill on a terrace above the sea", caption: "Outdoor kitchen assembly and installation" },
  { src: "/landing/terrace.jpg", w: 900, h: 1126, alt: "Large-format terrace tiles being levelled, with the sea beyond", caption: "Terrace waterproofing and tiling" },
  { src: "/landing/shower.jpg", w: 900, h: 1126, alt: "Tiled shower with a new tray, mixer and glass screen", caption: "Shower unit and glass screen installation" },
  { src: "/landing/planters.jpg", w: 900, h: 1126, alt: "A row of tiled planters on castors along a terrace", caption: "Custom manufactured planters" },
];

// Read left to right, top to bottom: planning first, then the build.
const STEVE_AT_WORK = [
  { src: "/landing/steve-laptop.jpg", w: 720, h: 900, alt: "Steve at his laptop, planning a job", caption: "Design and planning the work" },
  { src: "/landing/steve-beam.jpg", w: 720, h: 900, alt: "Steve lifting a timber beam into place for the mezzanine", caption: "Installing the mezzanine beam · 12/2025" },
  { src: "/landing/steve-loft.jpg", w: 720, h: 960, alt: "Steve on the mezzanine, guiding a pine stair stringer into place", caption: "Loft stair stringer alignment · 01/2026", pos: "60% 0" },
  { src: "/landing/loft-stair.jpg", w: 900, h: 900, alt: "The finished open-tread stair up to the mezzanine", caption: "The loft stairs and railings, installed · 01/2026" },
];

const WHAT_WE_DO = [
  "Plumbing repairs",
  "Electrical repairs",
  "Tiling, inside and out",
  "Kitchen and bathroom refits",
  "Made-to-measure carpentry",
  "General repairs",
  "Assembly and installations",
  "Water heater installation",
  "Fault finding",
  "Renovation project management",
];

export default async function Home() {
  const user = await currentUser();
  if (user) redirect("/dashboard");

  // C4-11: every figure below comes from `settings`. Nothing here is typed.
  const r = await rates();
  const waivers = await waiverAllowance();
  // C1-04 (6): non-members with something urgent are pointed to WhatsApp (shown only when the number is set).
  const whatsapp = await setting<string>("whatsapp_number", "");
  const whatsappHref = whatsapp ? `https://wa.me/${whatsapp.replace(/[^0-9]/g, "")}` : "";
  const phone = await setting<string>("contact_phone", "");
  return (
    <div className="landing">
      {/* C1-03: one grid. Steve's portrait sits on the right: beside the greeting on phones,
          beside the whole hero on computers. */}
      <section className="lp-hero">
        <h1 className="lp-h-title">
          Home maintenance, <span className="nb">engineered.</span>
        </h1>
        <img
          className="lp-portrait"
          src="/landing/steve-portrait.jpg"
          width={640}
          height={800}
          alt="Steve, who runs Solvo"
          fetchPriority="high"
          decoding="async"
        />
        <p className="lp-lede lp-h-lede">
          <strong>Hi, I&apos;m Steve.</strong> You schedule the work and I turn up on time to complete it.
        </p>
        {/* C1-03: the benefits as a short list, easy to take in on a phone. */}
        <ul className="lp-promise lp-h-list">
          <li>The root cause found and fixed properly</li>
          <li>Kept informed from first message to finished job</li>
          <li>A written report of what I did and why</li>
        </ul>
        <div className="lp-cta-col lp-h-cta">
          {/* C1-03: each choice with its explainer directly beneath it. The free account comes
              first and reads darker: it is the usual way to work with Steve. */}
          <div className="lp-choices" id="lp-hero-cta">
            <div className="lp-choice">
              <Link className="btn btn-primary" href="/signup">
                Create a free Solvo account
              </Link>
              <p className="lp-choice-main">
                The usual way to work with me: your house, jobs, estimates and reports all in one place.
              </p>
            </div>
            <div className="lp-choice">
              <Link className="btn btn-secondary" href="/enquire">
                Tell me what needs doing
              </Link>
              <p className="lp-choice-alt">
                For a one-off, non-emergency job if you&apos;d rather not create an account yet.
              </p>
            </div>
          </div>
          <div className="lp-choice-notes">
            {(phone || whatsappHref) && (
              <p className="muted lp-cta-note">
                Prefer to talk?{" "}
                {whatsappHref && (
                  <a href={whatsappHref} rel="noopener noreferrer" target="_blank">WhatsApp</a>
                )}
                {whatsappHref && phone && " or "}
                {phone && <a href={`tel:${phone.replace(/\s+/g, "")}`} className="nb">{formatPhone(phone)}</a>}
              </p>
            )}
          </div>
        </div>
        <p className="muted lp-hero-area">{serviceAreaNote(r)}</p>
      </section>

      {/* C1-04 (1): recent work, sideways on phones */}
      <div className="lp-strip" tabIndex={0} role="region" aria-label="Recent work">
        {RECENT_WORK.map((p, i) => (
          <figure key={p.src}>
            {/* The strip is on the first screen of a computer, so its photos load straight away. */}
            <img src={p.src} width={p.w} height={p.h} alt={p.alt} loading={i < 2 ? "eager" : "lazy"} fetchPriority={i === 0 ? "high" : undefined} decoding="async" />
            <figcaption className="lp-caption">{p.caption}</figcaption>
          </figure>
        ))}
      </div>

      {/* C1-04 (2): what a free account gives, the page's main offer. */}
      <section className="lp-section lp-account">
        <div>
          <h2>What you get with a free account</h2>
          <p className="muted">Free, with no commitment. You only pay for the work you book.</p>
        </div>
        <div>
          <ul className="lp-account-list">
            <li>
              <strong>A record of your house</strong>
              <span>Its details, rooms, photos and access notes in one place, so every visit starts informed.</span>
            </li>
            <li>
              <strong>Book and follow every job</strong>
              <span>Schedule work, approve each estimate, and see dates and progress as the job moves along.</span>
            </li>
            <li>
              <strong>Reports and documents kept for you</strong>
              <span>Every job report, quote and invoice, with photos, saved to your home&apos;s record.</span>
            </li>
            <li>
              <strong>A maintenance list</strong>
              <span>Note what needs doing one day, and turn it into a job when you&apos;re ready.</span>
            </li>
          </ul>
          <div className="btn-row" id="lp-account-cta">
            <Link className="btn btn-primary" href="/signup">Create a free Solvo account</Link>
          </div>
        </div>
      </section>

      {/* C1-04 (3): how a job goes. */}
      <section className="lp-section lp-how">
        <h2>How it works</h2>
        <ol className="lp-steps">
          <li>
            <span className="lp-k mono">1</span>
            <div>
              <h3>Tell me what needs doing</h3>
              <p className="muted">
                Include photos, a video or a voice note to help us scope the
                work accurately.
              </p>
            </div>
          </li>
          <li>
            <span className="lp-k mono">2</span>
            <div>
              <h3>Approve the estimate</h3>
              <p className="muted">
                Nothing is booked until you accept the time and price.
              </p>
            </div>
          </li>
          <li>
            <span className="lp-k mono">3</span>
            <div>
              <h3>We do the work</h3>
              <p className="muted">
                Everything in the estimate you approved. If we find something
                else, we explain it and ask first.
              </p>
            </div>
          </li>
          <li>
            <span className="lp-k mono">4</span>
            <div>
              <h3>You get the report</h3>
              <p className="muted">
                Photos of what we did and why, saved to your home&apos;s record.
              </p>
            </div>
          </li>
        </ol>
        <p className="lp-area">
          We cover about {r.serviceRadiusKm} km around {r.serviceBase}. No
          structural work, roofing, locks or permit work.{" "}
          <Link href="/enquire">Not sure? Ask us.</Link>
        </p>
      </section>

      {/* C1-04 (4) */}
      <section className="lp-section lp-who">
        <div className="lp-who-photos">
          {STEVE_AT_WORK.map((p) => (
            <figure key={p.src}>
              <img
                src={p.src}
                width={p.w}
                height={p.h}
                alt={p.alt}
                loading="lazy"
                decoding="async"
                style={p.pos ? { objectPosition: p.pos } : undefined}
              />
              <figcaption className="lp-caption">{p.caption}</figcaption>
            </figure>
          ))}
        </div>
        <div className="lp-who-text">
          <h2>Who comes to your house</h2>
          <p className="lp-lede">
            I coordinate each job, line up the parts and
            tools required, and I&apos;m on site to carry out the work. I turn
            up on schedule, explain the tasks to be completed and why, and
            report what I did.
          </p>
          <p>
            I&apos;m a qualified engineer with over 10 years in industry, and
            I&apos;ve worked in home maintenance and improvement for 6 years,
            the last 3 full time. I believe homeowners deserve better work, and
            to understand their house and how it works.
          </p>
          <p>
            When a job needs more hands, I bring in people I trust to work to
            the same standard.
          </p>
        </div>
      </section>

      {/* C1-04 (5) */}
      <section className="lp-section lp-what">
        <h2>What we do</h2>
        <div>
          <ul className="lp-cols">
            {WHAT_WE_DO.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
          <p className="muted lp-what-note">
            If the job is not for us, we&apos;ll tell you and recommend someone
            if we can.
          </p>
        </div>
      </section>

      {/* C1-04 (6) */}
      <section className="lp-section lp-price">
        <h2>What it costs</h2>
        <div className="lp-rates">
          <div className="lp-rate">
            <p className="lp-rl">Handyman</p>
            <p className="lp-rv mono">
              {eur(r.handymanNonMember)}
              <small> an hour</small>
            </p>
          </div>
          <div className="lp-rate">
            <p className="lp-rl">Plumbing and electrical</p>
            <p className="lp-rv mono">
              {eur(r.tradeNonMember)}
              <small> an hour</small>
            </p>
          </div>
          <div className="lp-rate">
            <p className="lp-rl">Call-out, booked ahead</p>
            <p className="lp-rv mono">{eur(r.calloutNonMember)}</p>
          </div>
        </div>
        <p className="muted lp-fine">
          {vatNote(r)} <Link href="/about">Everything about rates</Link>
        </p>
        {/* C1-04 (6): Solvo Plus as one quiet line, not a second offer. */}
        <p className="lp-plus-line">
          Lots of work, or several properties? Solvo Plus gives lower rates, monthly work credit and{" "}
          {waivers} free call-outs a month. <Link href="/about">See Solvo Plus</Link>
        </p>
        {!r.emergencyOpenToAll && whatsappHref && (
          <div className="lp-urgent">
            <p>Something urgent? Message us and we&apos;ll tell you straight away whether we can help.</p>
            <a className="btn btn-secondary" href={whatsappHref} rel="noopener noreferrer" target="_blank">
              Message us on WhatsApp
            </a>
          </div>
        )}
      </section>

      {/* C1-04 (7): the closing block, the same two actions as the hero. */}
      <section className="lp-section lp-close">
        <h2>Ready when you are</h2>
        <div className="btn-row" id="lp-close-cta">
          <Link className="btn btn-primary" href="/signup">
            Create a free Solvo account
          </Link>
          <Link className="btn btn-secondary" href="/enquire">
            Tell me what needs doing
          </Link>
        </div>
      </section>

      {/* C1-08: phones only; hidden while any Create a free Solvo account button on the page is on screen.
          Signed-in visitors never reach this page. */}
      <LandingStickyCta watch={["lp-hero-cta", "lp-account-cta", "lp-close-cta"]} />
    </div>
  );
}

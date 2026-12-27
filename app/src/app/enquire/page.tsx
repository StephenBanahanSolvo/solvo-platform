import Link from "next/link";
import Turnstile from "@/components/Turnstile";
import { turnstileSiteKey } from "@/lib/turnstile";
import LocateMe from "@/components/LocateMe";
import { currentUser } from "@/lib/auth";
import { db, setting } from "@/lib/db";
import UrgentContact from "@/components/UrgentContact";
import { waiverAllowance } from "@/lib/callout";
import { eur, perHour, rates, serviceAreaNote, vatNote } from "@/lib/rates";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tell me what needs doing" };

export default async function EnquirePage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; error?: string }>;
}) {
  const tsKey = await turnstileSiteKey();
  const { sent, error } = await searchParams;
  const user = await currentUser();
  const r = await rates();
  const waivers = await waiverAllowance();
  const jobTypes = await setting<string[]>("enquiry_job_types", [
    "Handyman",
    "Plumbing",
    "Electrical",
    "Something else",
  ]);
  const whatsapp = await setting<string>("whatsapp_number", "");
  // BR-50, C6-10, C6-11: no emergency option while emergencies are members only.
  const emergencyOpen = r.emergencyOpenToAll;
  const whatsappHref = whatsapp
    ? `https://wa.me/${whatsapp.replace(/[^0-9]/g, "")}`
    : "";

  // A signed-in member already told us all of this; asking again is rude.
  let address = "";
  if (user) {
    const d = await db();
    const p = await d
      .prepare(
        "SELECT address_text FROM properties WHERE user_id = ? ORDER BY created_at LIMIT 1",
      )
      .bind(user.id)
      .first<{ address_text: string | null }>();
    address = p?.address_text ?? "";
  }

  if (sent) {
    return (
      <div className="narrow">
        <h1>Thank you</h1>
        <div className="msg msg-ok" role="status">
          We have your enquiry. A member of the team will assess it and, for
          requested work, propose a date and time for a first visit. If it is urgent,
          reply to the email we have just sent you and put URGENT at the
          start of the subject — it reaches us directly.
        </div>
        <Link className="btn btn-secondary" href={user ? "/dashboard" : "/"}>
          {user ? "Back to my dashboard" : "Back to the start"}
        </Link>
      </div>
    );
  }

  return (
    <div className="narrow">
      <h1>Tell me what needs doing</h1>

      {user ? (
        <p>
          Tell us what is going on. A member of the team will assess your enquiry
          and, for requested work, propose a date and time for a first visit. As a signed-in
          client you can also <Link href="/jobs/new">ask for a job</Link> and pick a
          preferred time yourself.
        </p>
      ) : (
        <>
          <p>
            Tell us what is going on. A member of the team will assess your
            enquiry and, for requested work, propose a date and time for a
            first visit. You do not need an account to ask.
          </p>
          <p className="muted">
            To pick a time yourself and keep a record of your house and jobs,{" "}
            <Link href="/signup">create a free account</Link> instead.
          </p>
        </>
      )}

      {/* C6-02: non-member rates, from settings, with a route to membership.
          Until now this page carried no prices at all — the one page a
          non-member actually uses. */}
      {!user && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>What we charge</h2>
          <dl className="ratelist">
            <div>
              <dt>Handyman</dt>
              <dd>{perHour(r.handymanNonMember)}</dd>
            </div>
            <div>
              <dt>Plumbing and electrical</dt>
              <dd>{perHour(r.tradeNonMember)}</dd>
            </div>
            <div>
              <dt>Scheduled call-out</dt>
              <dd>{eur(r.calloutNonMember)}</dd>
            </div>
            <div>
              <dt>Emergency</dt>
              <dd>
                {emergencyOpen
                  ? `${eur(r.emergencyCallout)} plus ${perHour(r.emergencyHourly)}`
                  : "Solvo Plus only"}
              </dd>
            </div>
          </dl>
          <p className="muted">
            {vatNote(r)} {serviceAreaNote(r)}
          </p>
          <p>
            <strong>Solvo Plus members pay less.</strong> Handyman{" "}
            {perHour(r.handymanMember)}, plumbing and electrical{" "}
            {perHour(r.tradeMember)}, and {waivers} free call-outs a month on scheduled visits (valued {eur(r.calloutNonMember)} each).{" "}
            <Link href="/signup">
              Join Solvo Plus from {eur(r.membershipPriceEur)} a month
            </Link>
            .
          </p>
          {whatsappHref && (
            <p className="muted">
              Prefer to message?{" "}
              <a href={whatsappHref} rel="noopener noreferrer" target="_blank">
                WhatsApp us
              </a>
              .
            </p>
          )}
        </div>
      )}

      {error && (
        <div className="msg msg-error" role="alert">
          {error}
        </div>
      )}

      {!emergencyOpen && <UrgentContact />}

      <form method="post" action="/api/enquiries" className="card" encType="multipart/form-data">
        {/* C6-13: spam check — when the form was shown, and a field only bots fill in. */}
        <input type="hidden" name="form_t" value={Math.floor(Date.now() / 1000)} />
        <div className="visually-hidden" aria-hidden="true">
          <label htmlFor="hp_extra">Leave this empty</label>
          <input id="hp_extra" name="hp_extra" type="text" tabIndex={-1} autoComplete="off" defaultValue="" />
        </div>
        <div className="field">
          <label htmlFor="name">Your name</label>
          <input
            id="name"
            name="name"
            type="text"
            required
            autoComplete="name"
            defaultValue={user?.name ?? ""}
          />
        </div>
        <div className="field">
          <label htmlFor="email">Email address</label>
          <input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            defaultValue={user?.email ?? ""}
          />
        </div>
        <div className="field">
          <label htmlFor="phone">Phone number</label>
          <input
            id="phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            defaultValue={user?.phone ?? ""}
          />
        </div>
        <div className="field">
          <label htmlFor="address">Where is the property?</label>
          <p className="hint">{serviceAreaNote(r)}</p>
          <input id="address" name="address" type="text" defaultValue={address} />
        </div>
        {/* C6-03: type of job. The column has existed since the first
            migration; nothing ever wrote to it. */}
        <div className="field">
          <label htmlFor="job_type">What kind of work is it?</label>
          <select id="job_type" name="job_type" defaultValue="">
            <option value="">I am not sure</option>
            {jobTypes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        {emergencyOpen && (
          <div className="field">
            <label htmlFor="urgency">How urgent is it?</label>
            <select id="urgency" name="urgency" defaultValue="routine">
              <option value="routine">Routine — it can wait for a visit</option>
              <option value="emergency">Emergency — {r.emergencyDefinition}</option>
            </select>
          </div>
        )}
        <div className="field">
          <label htmlFor="description">What is the problem?</label>
          <textarea id="description" name="description" rows={5} required />
        </div>
        <div className="field">
          <label htmlFor="preferred">When would suit you?</label>
          <input id="preferred" name="preferred" type="text" />
        </div>

        <div className="field">
          <label htmlFor="files">Photos or a short video (optional)</label>
          <p className="hint">Up to 4 files, 25 MB each. A photo or two helps us arrive ready.</p>
          <input id="files" name="files" type="file" accept="image/*,video/*" multiple />
        </div>
        <LocateMe />

        <div className="checkbox">
          <input id="consent" name="consent" type="checkbox" required value="1" />
          <label htmlFor="consent">
            I agree that Solvo may store these details in order to reply. See the{" "}
            {/* Opens in a new tab on purpose: navigating away and coming back
                empties everything typed into this form. */}
            <a href="/privacy" target="_blank" rel="noopener noreferrer">
              privacy notice
            </a>
            <span className="hint-inline"> (opens in a new tab)</span>.
          </label>
        </div>

        <Turnstile siteKey={tsKey} action="enquiry" />
        <button className="btn btn-primary" type="submit">
          Send my enquiry
        </button>
      </form>
    </div>
  );
}

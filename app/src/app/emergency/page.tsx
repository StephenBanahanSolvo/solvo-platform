import Link from "next/link";
import { redirect } from "next/navigation";
import EmergencyActions from "@/components/EmergencyActions";
import { currentUser } from "@/lib/auth";
import { setting } from "@/lib/db";
import { canUseEmergency, eur, perHour, rates } from "@/lib/rates";
import UrgentContact from "@/components/UrgentContact";

export const dynamic = "force-dynamic";
export const metadata = { title: "Emergency" };

/** C20: what counts, what it costs, call or message — both numbers are settings (A9-02). */
export default async function EmergencyPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const r = await rates();
  const phone = await setting<string>("contact_phone", "");
  const whatsapp = await setting<string>("whatsapp_number", "");

  // BR-50, C20-01: members only at launch.
  if (!canUseEmergency(r, user)) {
    return (
      <div className="stack narrow">
        <h1>Emergency</h1>
        <div className="msg msg-error" role="note">
          <strong>If it is safe, turn off the water or the power at the mains first.</strong>
        </div>
        {/* C20-01 (critique F13): the ways to reach us first; Solvo Plus is a quiet line after them. */}
        <UrgentContact intro={false} />
        <p className="muted">
          Emergency call-outs are part of Solvo Plus: members get a {r.emergencyResponseHours}-hour response target
          for {r.emergencyDefinition}. <Link href="/join?step=3">See Solvo Plus</Link>
        </p>
        <p className="muted">Not urgent? <Link href="/jobs/new">Schedule work</Link> instead.</p>
      </div>
    );
  }

  return (
    <div className="stack narrow">
      <h1>Emergency</h1>
      <div className="msg msg-error" role="note">
        <strong>If it is safe, turn off the water or the power at the mains first.</strong>
      </div>
      <div className="card">
        <p>An emergency is {r.emergencyDefinition}. We aim to be with you within {r.emergencyResponseHours} hours — a target, not a guarantee.</p>
        <p>
          Emergency rates: {eur(r.emergencyCallout)} call-out plus {perHour(r.emergencyHourly)}. Membership discounts and
          free call-outs do not apply to emergencies.
        </p>
        {phone || whatsapp ? (
          <EmergencyActions phone={phone} whatsapp={whatsapp} />
        ) : (
          <p className="msg msg-info">
            Our emergency phone line is not set up yet. Please email us with URGENT at the start of the subject, or send an{" "}
            <Link href="/enquire">enquiry</Link>.
          </p>
        )}
      </div>
      <p className="muted">Not urgent? <Link href="/jobs/new">Schedule work</Link> instead.</p>
    </div>
  );
}

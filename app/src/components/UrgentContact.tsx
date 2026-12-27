import CopyText from "@/components/CopyText";
import { setting } from "@/lib/db";

/**
 * C6-11: while emergency service is members only (BR-50), anyone else gets a
 * plain way to reach Solvo about something urgent: WhatsApp and phone first,
 * then the email address shown in full with a Copy button. A mailto button
 * alone failed in testing (a webmail inbox opened with no new email), so the
 * address is always visible. Each line hides when its setting is blank.
 */
export default async function UrgentContact({ intro = true }: { intro?: boolean }) {
  const [email, phone, whatsapp] = await Promise.all([
    setting<string>("contact_email", ""),
    setting<string>("contact_phone", ""),
    setting<string>("whatsapp_number", ""),
  ]);
  if (!email && !phone && !whatsapp) return null;
  const wa = whatsapp ? `https://wa.me/${whatsapp.replace(/[^0-9]/g, "")}` : "";
  const subject = `mailto:${email}?subject=${encodeURIComponent("URGENT: ")}`;
  return (
    <div className="msg msg-info urgent-contact">
      {intro && (
        <p style={{ marginBottom: "0.6rem" }}>
          Emergency call-outs are for Solvo Plus members. If something is urgent, message or call us and we&apos;ll tell you
          straight away whether we can help.
        </p>
      )}
      <div className="btn-row">
        {wa && (
          <a className="btn btn-primary" href={wa} target="_blank" rel="noopener noreferrer">Message us on WhatsApp</a>
        )}
        {phone && (
          <a className="btn btn-secondary" href={`tel:${phone.replace(/\s+/g, "")}`}>Call us</a>
        )}
      </div>
      {email && (
        <p className="urgent-email" style={{ marginTop: "0.75rem", marginBottom: 0 }}>
          Or email <a href={subject}>{email}</a> with URGENT in the subject. <CopyText text={email} label="Copy address" />
        </p>
      )}
    </div>
  );
}

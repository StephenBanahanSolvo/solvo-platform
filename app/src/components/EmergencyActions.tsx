"use client";

/**
 * C20-02/C20-04: Call and Message are plain tel: and wa.me links, so they
 * work the moment they are tapped. The tap is logged on the way out with
 * sendBeacon, which survives the page being left — the log is a best effort
 * and never stands between the client and the call.
 */
export default function EmergencyActions({ phone, whatsapp }: { phone: string; whatsapp: string }) {
  const log = (channel: "call" | "whatsapp") => {
    try {
      navigator.sendBeacon("/api/emergency", new Blob([JSON.stringify({ channel })], { type: "application/json" }));
    } catch {
      // Never block the call on the log.
    }
  };
  return (
    <div className="btn-row">
      {phone && (
        <a className="btn btn-danger" href={`tel:${phone.replace(/[^+0-9]/g, "")}`} onClick={() => log("call")} style={{ fontSize: "1.1rem" }}>
          Call me
        </a>
      )}
      {whatsapp && (
        <a className="btn btn-primary" href={`https://wa.me/${whatsapp.replace(/[^0-9]/g, "")}`} target="_blank" rel="noopener noreferrer" onClick={() => log("whatsapp")}>
          Message me on WhatsApp
        </a>
      )}
    </div>
  );
}

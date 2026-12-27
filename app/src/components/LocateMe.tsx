"use client";

import { useState } from "react";

/**
 * Fills hidden lat/lng fields from the device's own location (C5-03's
 * "pin-drop fallback", without a map provider). Only useful at the property,
 * and entirely optional: without it the office checks the address by hand.
 */
export default function LocateMe({ lat, lng }: { lat?: number | null; lng?: number | null }) {
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(lat != null && lng != null ? { lat, lng } : null);
  const [msg, setMsg] = useState("");
  return (
    <div className="field">
      <input type="hidden" name="lat" value={pos?.lat ?? ""} />
      <input type="hidden" name="lng" value={pos?.lng ?? ""} />
      <button
        type="button"
        className="btn btn-secondary"
        onClick={() => {
          setMsg("");
          if (!navigator.geolocation) return setMsg("This browser cannot share its location.");
          navigator.geolocation.getCurrentPosition(
            (p) => setPos({ lat: Math.round(p.coords.latitude * 1e5) / 1e5, lng: Math.round(p.coords.longitude * 1e5) / 1e5 }),
            () => setMsg("Location was not shared. That is fine — we will check the address ourselves."),
            { enableHighAccuracy: true, timeout: 15000 },
          );
        }}
      >
        {pos ? "Location added — update it" : "I am at the property: use my location"}
      </button>
      <p className="hint muted" role="status" aria-live="polite" style={{ marginTop: "0.35rem" }}>
        {msg || (pos ? `Saved: ${pos.lat}, ${pos.lng}` : "Optional. Lets us confirm straight away that you are in our area.")}
      </p>
    </div>
  );
}

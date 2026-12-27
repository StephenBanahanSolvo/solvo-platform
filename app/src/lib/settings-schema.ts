/**
 * The settings an owner can edit in /admin/settings (A9-02, A9-03, A9-05).
 *
 * House rule: a setting appears here only once something reads it. A field
 * that changes nothing a person sees is worse than a constant, because it
 * looks configurable. Each entry names its reader so that stays checkable.
 */

export type SettingKind = "text" | "email" | "phone" | "number" | "money" | "percent" | "bool" | "gb" | "coord";

export const GB = 1024 ** 3;

export type SettingDef = {
  key: string;
  label: string;
  kind: SettingKind;
  hint?: string;
  ref?: string; // Steve's requirement ID
  min?: number;
  max?: number;
  reader: string; // where it is read, for whoever audits this list
};

export type SettingGroup = { id: string; title: string; intro?: string; items: SettingDef[] };

export const SETTING_GROUPS: SettingGroup[] = [
  {
    id: "business",
    title: "Business details",
    intro: "How clients reach you, and where you work. Shown on the public site.",
    items: [
      { key: "contact_phone", label: "Phone number", kind: "phone", ref: "A9-02, C20-02", hint: "Leave blank to hide every \"call us\" line.", reader: "layout footer, C20" },
      { key: "whatsapp_number", label: "WhatsApp Business number", kind: "phone", ref: "A9-02, C6-07, C20-02", hint: "International format, e.g. +351 912 345 678.", reader: "layout footer, /enquire, C20" },
      { key: "instagram_url", label: "Instagram page", kind: "text", ref: "C1-06", hint: "Full link, e.g. https://www.instagram.com/solvohome. Leave blank to hide it.", reader: "layout footer" },
      { key: "contact_email", label: "Public email address", kind: "email", ref: "A9-02", hint: "Must be a mailbox that receives mail.", reader: "layout footer" },
      { key: "admin_email", label: "Office notifications go to", kind: "email", ref: "Section 4 notifications", hint: "Every new request, enquiry and emergency is emailed here.", reader: "src/lib/notify.ts, enquiries" },
      { key: "service_base", label: "Base location", kind: "text", ref: "BR-12", reader: "src/lib/rates.ts serviceAreaNote" },
      { key: "service_radius_km", label: "Service radius (km)", kind: "number", ref: "BR-12", min: 1, max: 200, reader: "src/lib/rates.ts serviceAreaNote" },
      { key: "service_base_lat", label: "Base latitude", kind: "coord", ref: "BR-12, C5-04", hint: "Where the radius is measured from, e.g. 38.9627.", reader: "src/lib/coverage.ts" },
      { key: "service_base_lng", label: "Base longitude", kind: "coord", ref: "BR-12, C5-04", hint: "e.g. -9.4149.", reader: "src/lib/coverage.ts" },
      { key: "out_of_scope", label: "Work we do not take on", kind: "text", ref: "BR-14", reader: "/about, home page" },
    ],
  },
  {
    id: "pricing",
    title: "Pricing and membership",
    intro: "Every price on the site and in proposals is read from here. All amounts in euros.",
    items: [
      { key: "membership_price_eur", label: "Membership, per month", kind: "money", ref: "BR-01", reader: "rates.ts" },
      { key: "membership_credit_eur", label: "Credit included each month", kind: "money", ref: "BR-02", reader: "rates.ts" },
      { key: "credit_rollover_months", label: "Credit rolls over for (months)", kind: "number", ref: "BR-05", min: 0, max: 24, reader: "rates.ts" },
      { key: "minimum_term_months", label: "Minimum term (months)", kind: "number", ref: "BR-06", min: 0, max: 24, reader: "rates.ts" },
      { key: "rate_handyman_member", label: "Handyman, members (per hour)", kind: "money", ref: "BR-07", reader: "rates.ts" },
      { key: "rate_handyman_nonmember", label: "Handyman, non-members (per hour)", kind: "money", ref: "BR-07", reader: "rates.ts" },
      { key: "rate_trade_member", label: "Plumbing and electrical, members (per hour)", kind: "money", ref: "BR-08", reader: "rates.ts" },
      { key: "rate_trade_nonmember", label: "Plumbing and electrical, non-members (per hour)", kind: "money", ref: "BR-08", reader: "rates.ts" },
      { key: "rate_callout_nonmember", label: "Call-out, non-members", kind: "money", ref: "BR-04", reader: "rates.ts" },
      { key: "rate_emergency_callout", label: "Emergency call-out", kind: "money", ref: "BR-09", reader: "rates.ts" },
      { key: "rate_emergency_hourly", label: "Emergency, per hour", kind: "money", ref: "BR-09", reader: "rates.ts" },
      { key: "billing_grace_minutes", label: "Grace before the next quarter hour is billed (minutes)", kind: "number", ref: "BR-46", hint: "Time past a quarter hour below this is not charged. With 5, 1 h 04 bills as 1 h and 1 h 05 as 1 h 15.", min: 0, max: 14, reader: "src/lib/billing-time.ts (Complete the job, office review)" },
      { key: "service_member_discount_pct", label: "Member discount on services (%)", kind: "number", ref: "BR-51", min: 0, max: 100, reader: "rates.ts servicePrice" },
      { key: "prices_include_vat", label: "Prices include IVA", kind: "bool", ref: "C1-05", reader: "rates.ts vatNote" },
      { key: "emergency_definition", label: "What counts as an emergency", kind: "text", ref: "BR-10", reader: "rates.ts" },
      { key: "emergency_response_hours", label: "Emergency response target (hours)", kind: "number", ref: "BR-11", min: 1, max: 48, reader: "rates.ts" },
      { key: "emergency_open_to_all", label: "Emergency service open to everyone", kind: "bool", ref: "BR-50, C6-10, C6-11", hint: "Off: only members see the emergency button. On: free accounts get it too, and the enquiry form asks how urgent it is.", reader: "rates.ts canUseEmergency, /enquire" },
    ],
  },
  {
    id: "jobs",
    title: "Job settings",
    intro: "Job types are edited on their own below.",
    items: [
      { key: "response_cutoff_hours", label: "Client must answer a proposal this many hours before the visit", hint: "For a visit sooner than this, the deadline defaults to the start time and the office can change it (BR-32).", kind: "number", ref: "BR-31", min: 0, max: 720, reader: "src/lib/jobs.ts responseDeadline" },
      { key: "reschedule_requests_per_job", label: "New-time requests allowed per job", kind: "number", ref: "C14-04", hint: "Not shown to clients. After this many, the job page asks them to message the office instead.", min: 0, max: 20, reader: "src/lib/reschedule.ts" },
      { key: "slot_minutes", label: "Booking slot length (minutes)", kind: "number", ref: "C17-02", min: 15, max: 480, reader: "src/lib/availability.ts" },
      { key: "video_max_seconds", label: "Longest video a client may upload (seconds)", kind: "number", ref: "C16-04", min: 5, max: 600, reader: "media upload" },
      { key: "client_quota_bytes", label: "Storage allowance, members (GB)", kind: "gb", ref: "BR-21", min: 0, max: 1000, reader: "src/lib/storage.ts" },
      { key: "client_quota_free_bytes", label: "Storage allowance, free accounts (GB)", kind: "gb", ref: "BR-21", min: 0, max: 1000, reader: "src/lib/storage.ts" },
      { key: "document_max_mb", label: "Largest document (MB)", kind: "number", ref: "BR-21", min: 1, max: 95, reader: "src/lib/documents.ts" },
    ],
  },
];

export const ALL_SETTINGS: SettingDef[] = SETTING_GROUPS.flatMap((g) => g.items);

/** Parse a posted value into what is stored (JSON). Returns an error string on bad input. */
export function parseSetting(def: SettingDef, raw: string | null): { value: unknown } | { error: string } {
  const v = (raw ?? "").trim();
  switch (def.kind) {
    case "bool":
      return { value: v === "1" || v === "on" || v === "true" };
    case "coord": {
      const c = Number(v.replace(",", "."));
      if (v === "" || !Number.isFinite(c) || Math.abs(c) > 180) return { error: `${def.label}: a decimal like 38.9627 or -9.4149.` };
      return { value: c };
    }
    case "gb": {
      const g = Number(v.replace(",", "."));
      if (v === "" || !Number.isFinite(g) || g < 0 || g > (def.max ?? 1000)) return { error: `${def.label}: give a number of gigabytes.` };
      return { value: Math.round(g * GB) };
    }
    case "number":
    case "money":
    case "percent": {
      if (v === "") return { error: `${def.label}: a number is needed.` };
      const n = Number(v.replace(",", "."));
      if (!Number.isFinite(n)) return { error: `${def.label}: "${v}" is not a number.` };
      if (def.min !== undefined && n < def.min) return { error: `${def.label}: at least ${def.min}.` };
      if (def.max !== undefined && n > def.max) return { error: `${def.label}: at most ${def.max}.` };
      if (n < 0) return { error: `${def.label}: cannot be negative.` };
      return { value: n };
    }
    case "email":
      if (v && !/^[^@\s]+@[^@\s.]+\.[^@\s]+$/.test(v)) return { error: `${def.label}: that does not look like an email address.` };
      return { value: v };
    case "phone":
      if (v && !/^\+?[0-9 ()-]{6,20}$/.test(v)) return { error: `${def.label}: digits, spaces and an optional leading + only.` };
      return { value: v };
    default:
      if (v.length > 500) return { error: `${def.label}: too long.` };
      return { value: v };
  }
}

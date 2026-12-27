import { settings } from "@/lib/db";

/**
 * Every published price, term and coverage statement, read from `settings`.
 *
 * This module exists so that no page ever types a number. Steve's spec is
 * explicit about it — P-06 ("Rates, tiers, credit rollover, service radius and
 * base location are settings, not hard-coded") and C4-11 ("All rates and terms
 * are read from settings, never typed into the page") — and phase 1 printed
 * them as literals anyway. One `UPDATE` must change every page at once, which
 * means exactly one reader.
 *
 * It is a single `settings()` call, not a dozen `setting()` calls, because the
 * pages that show prices show several at a time.
 */

export type Rates = {
  membershipPriceEur: number;
  membershipCreditEur: number;
  creditRolloverMonths: number;
  minimumTermMonths: number;

  handymanMember: number;
  handymanNonMember: number;
  tradeMember: number;
  tradeNonMember: number;
  calloutNonMember: number;
  emergencyCallout: number;
  emergencyHourly: number;

  pricesIncludeVat: boolean;
  vatLabel: string;

  serviceBase: string;
  serviceRadiusKm: number;

  emergencyDefinition: string;
  emergencyResponseHours: number;
  /** BR-50: false at launch, when emergency service is for members only. */
  emergencyOpenToAll: boolean;
  /** BR-51: members pay this percentage less for a service (C22). */
  serviceMemberDiscountPct: number;
};

function num(v: unknown, fallback: number): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function text(v: unknown, fallback: string): string {
  return typeof v === "string" && v.trim() ? v : fallback;
}

/**
 * Fallbacks match the values seeded in `0005_rates_and_service_area.sql`. They
 * exist so a missing row degrades to the right number rather than to `NaN` on
 * a live page; they are not a second source of truth, and changing one here
 * changes nothing in production.
 */
export async function rates(): Promise<Rates> {
  const s = await settings();
  return {
    membershipPriceEur: num(s.membership_price_eur, 59),
    membershipCreditEur: num(s.membership_credit_eur, 30),
    creditRolloverMonths: num(s.credit_rollover_months, 3),
    minimumTermMonths: num(s.minimum_term_months, 1),

    handymanMember: num(s.rate_handyman_member, 30),
    handymanNonMember: num(s.rate_handyman_nonmember, 35),
    tradeMember: num(s.rate_trade_member, 54),
    tradeNonMember: num(s.rate_trade_nonmember, 60),
    calloutNonMember: num(s.rate_callout_nonmember, 40),
    emergencyCallout: num(s.rate_emergency_callout, 120),
    emergencyHourly: num(s.rate_emergency_hourly, 60),

    pricesIncludeVat: s.prices_include_vat !== false,
    vatLabel: text(s.vat_label, "IVA"),

    serviceBase: text(s.service_base, "Ericeira"),
    serviceRadiusKm: num(s.service_radius_km, 15),

    emergencyDefinition: text(
      s.emergency_definition,
      "active leaks, total power loss, and toilet or shower overflows",
    ),
    emergencyResponseHours: num(s.emergency_response_hours, 2),
    emergencyOpenToAll: s.emergency_open_to_all === true,
    serviceMemberDiscountPct: Math.min(100, Math.max(0, num(s.service_member_discount_pct, 5))),
  };
}

/** BR-50, C3-05, C20-01: may this person use the emergency button and screen? */
export function canUseEmergency(r: Rates, user: { is_member: number } | null): boolean {
  return r.emergencyOpenToAll || !!user?.is_member;
}

/**
 * BR-51, C22-01, A2-15: what a service costs this person. Members pay the
 * listed price less the member discount, rounded to the cent.
 */
export function servicePrice(r: Rates, listed: number, isMember: boolean): number {
  if (!isMember) return listed;
  return Math.round(listed * (100 - r.serviceMemberDiscountPct)) / 100;
}

/** `30` -> `€30`. Whole euros, because every published rate is one. */
export function eur(amount: number): string {
  return `€${Math.round(amount)}`;
}

/** `30` -> `€30 an hour`. UK English, spelled out, never "€30/h". */
export function perHour(amount: number): string {
  return `${eur(amount)} an hour`;
}

/**
 * C1-05 and C4-05: the tax position, as one sentence fragment to sit under a
 * price. Returns an empty string when a business publishes tax-exclusive
 * prices, so callers can render it unconditionally.
 */
export function vatNote(r: Rates): string {
  return r.pricesIncludeVat ? `All prices include ${r.vatLabel}.` : "";
}

/**
 * C1-05, C4-09, BR-12: the coverage sentence, derived from the base and the
 * radius rather than stored, so the two cannot drift apart (house rule 8).
 */
export function serviceAreaNote(r: Rates): string {
  return `We cover about ${r.serviceRadiusKm} km around ${r.serviceBase}.`;
}

/**
 * BR-42 + A4-10: the hourly rate one client pays for one pricing kind.
 * Members pay the member rate; a per-client override (the legacy €25/h
 * handyman rate) replaces whichever applies. `quote` has no hourly rate.
 */
export function hourlyRate(
  r: Rates,
  pricing: "handyman" | "trade" | "quote",
  isMember: boolean,
  overrides: Partial<Record<"handyman" | "trade", number>> = {},
): number | null {
  if (pricing === "quote") return null;
  const o = overrides[pricing];
  if (typeof o === "number" && Number.isFinite(o)) return o;
  if (pricing === "handyman") return isMember ? r.handymanMember : r.handymanNonMember;
  return isMember ? r.tradeMember : r.tradeNonMember;
}

/** One line's money (BR-43): hours at its rate, or its quoted price. */
export function lineAmount(l: {
  mode: "hours" | "quote";
  hours?: number | null;
  actual_hours?: number | null;
  rate_eur?: number | null;
  quote_eur?: number | null;
}, useActual = false): number {
  if (l.mode === "quote") return l.quote_eur ?? 0;
  const h = (useActual ? (l.actual_hours ?? l.hours) : l.hours) ?? 0;
  return h * (l.rate_eur ?? 0);
}

/** `52.5` -> `€52.50`; whole amounts stay `€52`. For bills, not rate cards. */
export function eurExact(amount: number): string {
  const v = Math.round(amount * 100) / 100;
  return Number.isInteger(v) ? `€${v}` : `€${v.toFixed(2)}`;
}

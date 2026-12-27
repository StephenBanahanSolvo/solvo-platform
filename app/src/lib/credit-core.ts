/**
 * Pure credit arithmetic, shared by the app and the cron (which cannot use
 * the request-scoped db helpers). No imports, no I/O.
 *
 * Every top-up (and positive adjustment) is a LOT with its own expiry
 * (BR-05: unused credit rolls over for 3 months). Anything that removes
 * credit consumes the lots that expire soonest first, so a member never loses
 * credit to expiry while holding older credit that was spent instead. A lot
 * already past its expiry cannot be spent, even if the expiry row has not
 * been written yet — "available" is what is true now, not what the cron last
 * recorded.
 */

export type CreditEntry = {
  id: string;
  kind: "topup" | "deduction" | "expiry" | "forfeit" | "adjustment";
  amount_eur: number;
  expires_at: number | null;
  source_id: string | null;
  created_at: number;
};

export type Lot = { id: string; remaining: number; expires_at: number | null; created_at: number };

const cents = (n: number) => Math.round(n * 100) / 100;

export function computeLots(entries: CreditEntry[], at: number): { lots: Lot[]; all: Lot[]; available: number } {
  const lots: Lot[] = [];
  const sorted = [...entries].sort((a, b) => a.created_at - b.created_at || (a.amount_eur > 0 ? -1 : 1));
  for (const e of sorted) {
    if (e.amount_eur > 0) {
      lots.push({ id: e.id, remaining: e.amount_eur, expires_at: e.expires_at, created_at: e.created_at });
      continue;
    }
    if (e.kind === "expiry") {
      const lot = lots.find((l) => l.id === e.source_id);
      if (lot) lot.remaining = 0;
      continue;
    }
    let need = -e.amount_eur;
    const usable = lots
      .filter((l) => l.remaining > 0 && (l.expires_at === null || l.expires_at > e.created_at))
      .sort((a, b) => (a.expires_at ?? Infinity) - (b.expires_at ?? Infinity) || a.created_at - b.created_at);
    for (const l of usable) {
      if (need <= 0) break;
      const take = Math.min(l.remaining, need);
      l.remaining = cents(l.remaining - take);
      need = cents(need - take);
    }
  }
  const live = lots.filter((l) => l.remaining > 0 && (l.expires_at === null || l.expires_at > at));
  return { lots: live, all: lots.filter((l) => l.remaining > 0), available: cents(live.reduce((s, l) => s + l.remaining, 0)) };
}

/** Lots whose expiry has passed with credit left in them: what the cron must write off. */
export function lapsedLots(entries: CreditEntry[], at: number): Lot[] {
  return computeLots(entries, at).all.filter((l) => l.expires_at !== null && l.expires_at <= at);
}

/** Add calendar months to an instant (UTC arithmetic; a month later, same time of day). */
export function addMonths(unix: number, months: number): number {
  const d = new Date(unix * 1000);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return Math.floor(d.getTime() / 1000);
}

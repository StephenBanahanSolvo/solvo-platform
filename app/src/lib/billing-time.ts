import { settings } from "@/lib/db";

/**
 * BR-46: billed time is counted in quarter hours, rounded up, with a grace:
 * minutes past a quarter hour below the grace are not charged (grace 5:
 * 1 h 04 → 1 h, 1 h 05 → 1 h 15). Any time recorded bills at least one quarter.
 */
export function billedQuarters(minutes: number, graceMin: number): number {
  if (!(minutes > 0)) return 0;
  const m = Math.round(minutes * 1000) / 1000; // 1.5 h typed as 1.5000001 stays 90 minutes
  const whole = Math.floor(m / 15);
  const over = m - whole * 15;
  const q = whole + (over > 0 && over >= graceMin ? 1 : 0);
  return Math.max(1, q);
}

export async function billingGraceMinutes(): Promise<number> {
  const n = Number((await settings()).billing_grace_minutes);
  return Number.isFinite(n) && n >= 0 && n < 15 ? n : 5;
}

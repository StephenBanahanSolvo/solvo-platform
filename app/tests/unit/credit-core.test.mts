import { computeLots, lapsedLots, addMonths } from "../../src/lib/credit-core.ts";
const D = 86400;
const e = (id: string, kind: any, amt: number, at: number, exp: number | null = null, src: string | null = null) => ({ id, kind, amount_eur: amt, expires_at: exp, source_id: src, created_at: at });
const assert = (c: boolean, m: string) => { if (!c) { console.log("FAIL", m); process.exitCode = 1; } else console.log("ok", m); };
// two topups, a deduction spends the older (sooner-expiring) one first
let E = [e("t1", "topup", 30, 0, 90 * D), e("t2", "topup", 30, 30 * D, 120 * D), e("d1", "deduction", -40, 40 * D)];
let r = computeLots(E, 50 * D);
assert(r.available === 20 && r.lots.length === 1 && r.lots[0].id === "t2", "FIFO by expiry: 60-40 = 20 left, all in t2");
// at day 100, t1 has expired but it was fully spent; t2 still live
assert(computeLots(E, 100 * D).available === 20, "spent lot expiring loses nothing");
// unspent lot lapses
E = [e("t1", "topup", 30, 0, 90 * D), e("t2", "topup", 30, 30 * D, 120 * D), e("d1", "deduction", -10, 40 * D)];
assert(computeLots(E, 100 * D).available === 30, "at day 100 only t2 counts (t1's 20 lapsed)");
assert(lapsedLots(E, 100 * D).length === 1 && lapsedLots(E, 100 * D)[0].remaining === 20, "cron writes off 20 from t1");
E.push(e("x1", "expiry", -20, 100 * D, null, "t1"));
assert(lapsedLots(E, 101 * D).length === 0 && computeLots(E, 101 * D).available === 30, "after the expiry row, nothing left to write off");
// deduction cannot use an expired lot
E = [e("t1", "topup", 30, 0, 10 * D), e("d1", "deduction", -5, 20 * D)];
assert(computeLots(E, 21 * D).available === 0, "an expired lot cannot pay");
// forfeit empties everything
E = [e("t1", "topup", 30, 0, 90 * D), e("a1", "adjustment", 12.5, 1, null), e("f", "forfeit", -42.5, 5)];
assert(computeLots(E, 6).available === 0, "forfeit takes all");
assert(addMonths(Date.UTC(2026, 0, 31) / 1000, 1) === Date.UTC(2026, 1, 28) / 1000, "31 Jan + 1 month = 28 Feb");

import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { auditStmt } from "@/lib/audit";
import { canSeeFinances, isOffice } from "@/lib/authz";
import { db, now } from "@/lib/db";
import { redirectTo, safeReturnTo, str } from "@/lib/http";
import { jobTypes } from "@/lib/jobtypes";
import { hourlyRate, rates } from "@/lib/rates";

export const dynamic = "force-dynamic";

/**
 * A4-10 / A9-04: per-client rate overrides and internal notes. A4-20: a
 * changed rate also re-prices the hourly lines on the client's jobs not yet
 * released, where a line still carries the rate the client had before.
 */
export async function POST(req: NextRequest) {
  const me = await currentUser();
  if (!me) return redirectTo("/login");
  if (!isOffice(me)) return redirectTo("/dashboard?denied=1");
  const form = await req.formData();
  const userId = str(form.get("user_id"));
  const back = safeReturnTo(form.get("return_to"), "/admin/users");
  const go = (k: "ok" | "error", m: string) => redirectTo(`${back}${back.includes("?") ? "&" : "?"}${k}=${encodeURIComponent(m)}`);
  const d = await db();
  const stmts: D1PreparedStatement[] = [
    d.prepare("UPDATE users SET internal_notes = ?, updated_at = ? WHERE id = ?").bind(str(form.get("internal_notes")).slice(0, 5000) || null, now(), userId),
  ];
  const changes: Record<string, number | null> = {};
  const client = await d.prepare("SELECT id, is_member FROM users WHERE id = ?").bind(userId).first<{ id: string; is_member: number }>();
  const { results: oldRows } = await d.prepare("SELECT pricing, rate_eur FROM client_rates WHERE user_id = ?").bind(userId).all<{ pricing: "handyman" | "trade"; rate_eur: number }>();
  const oldOverrides: Partial<Record<"handyman" | "trade", number>> = {};
  for (const o of oldRows ?? []) oldOverrides[o.pricing] = o.rate_eur;
  if (canSeeFinances(me)) {
    for (const k of ["handyman", "trade"] as const) {
      const raw = str(form.get(`rate_${k}`));
      if (!raw) {
        stmts.push(d.prepare("DELETE FROM client_rates WHERE user_id = ? AND pricing = ?").bind(userId, k));
        changes[k] = null;
        continue;
      }
      const v = Number(raw.replace(",", "."));
      if (!Number.isFinite(v) || v < 0 || v > 500) return go("error", "A rate override must be a number of euros per hour.");
      stmts.push(
        d
          .prepare(
            `INSERT INTO client_rates (user_id, pricing, rate_eur, updated_at) VALUES (?, ?, ?, ?)
             ON CONFLICT(user_id, pricing) DO UPDATE SET rate_eur = excluded.rate_eur, updated_at = excluded.updated_at`,
          )
          .bind(userId, k, v, now()),
      );
      changes[k] = v;
    }
  }
  // A4-20: carry a changed rate onto the client's open jobs.
  let repriced = 0;
  if (client && canSeeFinances(me)) {
    const r = await rates();
    const newOverrides: Partial<Record<"handyman" | "trade", number>> = {};
    for (const k of ["handyman", "trade"] as const) if (changes[k] != null) newOverrides[k] = changes[k]!;
    const types = await jobTypes();
    const { results: jobs } = await d
      .prepare(
        `SELECT id FROM jobs WHERE user_id = ? AND is_emergency = 0
            AND status IN ('Requested','Proposed','Confirmed','In progress','Under review')`,
      )
      .bind(userId)
      .all<{ id: string }>();
    const ids = (jobs ?? []).map((j) => j.id);
    for (const t of types) {
      if (t.pricing !== "handyman" && t.pricing !== "trade") continue;
      const was = hourlyRate(r, t.pricing, !!client.is_member, oldOverrides);
      const is = hourlyRate(r, t.pricing, !!client.is_member, newOverrides);
      if (was == null || is == null || was === is || !ids.length) continue;
      const res = await d
        .prepare(
          `UPDATE job_lines SET rate_eur = ?, updated_at = ?
            WHERE job_id IN (${ids.map(() => "?").join(",")}) AND type_key = ? AND mode = 'hours' AND rate_eur = ?`,
        )
        .bind(is, now(), ...ids, t.key, was)
        .run();
      repriced += res.meta.changes ?? 0;
    }
  }
  stmts.push(await auditStmt(me, "user", userId, "terms", { rates: changes, repriced_lines: repriced }));
  await d.batch(stmts);
  return go(
    "ok",
    repriced
      ? `Saved. ${repriced} line${repriced === 1 ? "" : "s"} on this client's open jobs now use the new rate; released invoices are not changed.`
      : "Saved.",
  );
}

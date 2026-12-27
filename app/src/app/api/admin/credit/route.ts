import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { auditStmt } from "@/lib/audit";
import { canSeeFinances } from "@/lib/authz";
import { giveStmt, takeStmt, topupStmt } from "@/lib/credit";
import { db } from "@/lib/db";
import { redirectTo, safeReturnTo, str } from "@/lib/http";
import { eurExact } from "@/lib/rates";

export const dynamic = "force-dynamic";

/** A4-05: record a month's credit, or adjust by hand with a reason. Finance-visible staff only. */
export async function POST(req: NextRequest) {
  const me = await currentUser();
  if (!me) return redirectTo("/login");
  if (!canSeeFinances(me)) return redirectTo("/admin?error=" + encodeURIComponent("You do not have access to money."));
  const form = await req.formData();
  const userId = str(form.get("user_id"));
  const back = safeReturnTo(form.get("return_to"), "/admin/users");
  const go = (k: "ok" | "error", m: string) => redirectTo(`${back}${back.includes("?") ? "&" : "?"}${k}=${encodeURIComponent(m)}#credit`);
  const amount = Math.round(Number(str(form.get("amount")).replace(",", ".")) * 100) / 100;
  if (!Number.isFinite(amount) || amount === 0) return go("error", "Give an amount.");
  const d = await db();
  const client = await d.prepare("SELECT id, email FROM users WHERE id = ? AND role = 'client'").bind(userId).first<{ id: string; email: string }>();
  if (!client) return go("error", "That client no longer exists.");

  if (str(form.get("action")) === "topup") {
    if (amount < 0) return go("error", "A payment adds credit; use Adjust to remove.");
    await d.batch([await topupStmt(userId, amount, me.id, "Solvo Plus payment recorded"), await auditStmt(me, "credit", userId, "topup", { amount })]);
    return go("ok", `${eurExact(amount)} of credit added.`);
  }
  const reason = str(form.get("reason")).slice(0, 300);
  if (!reason) return go("error", "Every manual adjustment needs a reason.");
  if (amount > 0) {
    await d.batch([await giveStmt(userId, amount, { by: me.id, reason }), await auditStmt(me, "credit", userId, "adjust", { amount, reason })]);
    return go("ok", `${eurExact(amount)} added.`);
  }
  const take = await takeStmt(userId, -amount, "adjustment", { by: me.id, reason });
  if (!take.stmt) return go("error", "There is no credit to remove.");
  await d.batch([take.stmt, await auditStmt(me, "credit", userId, "adjust", { amount: -take.taken, reason })]);
  return go("ok", `${eurExact(take.taken)} removed${take.taken < -amount ? " (all that was available)" : ""}.`);
}

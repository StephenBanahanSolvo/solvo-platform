import { NextRequest } from "next/server";
import { isOffice } from "@/lib/authz";
import { db, now } from "@/lib/db";
import { auditStmt } from "@/lib/audit";
import { takeStmt } from "@/lib/credit";
import { eurExact } from "@/lib/rates";
import { currentUser } from "@/lib/auth";
import { redirectTo, safeReturnTo, str } from "@/lib/http";
import { stripe, StripeError } from "@/lib/stripe";

export const dynamic = "force-dynamic";

/** A4-14: membership activated by hand (paid outside Stripe), or ended by the office. */
export async function POST(req: NextRequest) {
  const admin = await currentUser();
  if (!admin) return redirectTo("/login");
  if (!isOffice(admin)) return redirectTo("/dashboard?denied=1");

  const form = await req.formData();
  const userId = str(form.get("user_id"));
  const isMember = str(form.get("is_member")) === "1";
  const back = safeReturnTo(form.get("return_to"), "/admin/users");

  const d = await db();
  // A4-14: ending a Stripe membership by hand also stops its payments.
  if (!isMember) {
    const sub = await d.prepare("SELECT stripe_subscription_id, membership_source FROM users WHERE id = ?").bind(userId).first<{ stripe_subscription_id: string | null; membership_source: string | null }>();
    if (sub?.membership_source === "stripe" && sub.stripe_subscription_id) {
      try {
        await stripe("DELETE", `subscriptions/${sub.stripe_subscription_id}`);
      } catch (e) {
        if (!(e instanceof StripeError)) throw e;
        if (!/No such subscription|canceled/i.test(e.message)) {
          const sep = back.includes("?") ? "&" : "?";
          return redirectTo(`${back}${sep}error=${encodeURIComponent(`Stripe did not stop the payments: ${e.message}`)}`);
        }
      }
      await d.prepare("UPDATE users SET stripe_sub_status = 'canceled', membership_ends_at = NULL, membership_source = NULL WHERE id = ?").bind(userId).run();
    }
  }
  // BR-24: unused credit is forfeited, with no refund, when a membership ends.
  const forfeit = isMember ? { stmt: null, taken: 0 } : await takeStmt(userId, Infinity, "forfeit", { by: admin.id, reason: "Membership ended (BR-24)" });
  await d.batch([
    d
      .prepare(
        "UPDATE users SET is_member = ?, membership_requested_at = NULL, membership_source = CASE WHEN ? = 1 THEN COALESCE(membership_source, 'manual') ELSE NULL END, member_since = CASE WHEN ? = 1 AND member_since IS NULL THEN ? ELSE member_since END, updated_at = ? WHERE id = ?",
      )
      .bind(isMember ? 1 : 0, isMember ? 1 : 0, isMember ? 1 : 0, now(), now(), userId),
    ...(forfeit.stmt ? [forfeit.stmt] : []),
    await auditStmt(admin, "user", userId, isMember ? "membership:on" : "membership:off", { forfeited: forfeit.taken }),
  ]);

  const sep = back.includes("?") ? "&" : "?";
  return redirectTo(
    back +
      sep +
      "ok=" +
      encodeURIComponent(
        isMember
          ? "Solvo Plus activated."
          : `Solvo Plus deactivated.${forfeit.taken ? ` ${eurExact(forfeit.taken)} of unused credit was forfeited.` : ""}`,
      ),
  );
}

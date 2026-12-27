import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { db, now } from "@/lib/db";
import { redirectTo } from "@/lib/http";
import { syncSession, type CheckoutSession } from "@/lib/payments";
import { stripe, StripeError } from "@/lib/stripe";

export const dynamic = "force-dynamic";

/**
 * Where Stripe sends the client after its page. Runs the same sync as the
 * webhook, so the result shows at once even if the webhook is a moment behind.
 */
export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");
  const sp = req.nextUrl.searchParams;
  const id = sp.get("session_id") ?? "";
  const to = sp.get("to") ?? "";
  const dest = to === "join" ? "/dashboard?welcome=1" : to === "account" ? "/account" : /^\/jobs\/[0-9A-Z]+$/.test(to) ? to : "/dashboard";
  const sep = dest.includes("?") ? "&" : "?";
  if (!/^cs_[A-Za-z0-9_]+$/.test(id)) return redirectTo(dest);
  let s: CheckoutSession;
  try {
    s = await stripe<CheckoutSession>("GET", `checkout/sessions/${id}`);
  } catch (e) {
    if (e instanceof StripeError) return redirectTo(dest);
    throw e;
  }
  if (s.metadata?.user_id !== user.id) return redirectTo("/dashboard");
  await syncSession(s);
  if (to === "join") {
    const d = await db();
    await d.prepare("UPDATE users SET signup_step = 5, updated_at = ? WHERE id = ?").bind(now(), user.id).run();
    return redirectTo(dest);
  }
  if (s.mode === "subscription") return redirectTo(`${dest}${sep}ok=${encodeURIComponent("Welcome to Solvo Plus. Your added benefits are available from your account.")}`);
  const msg = s.payment_status === "paid" ? "Thank you, your payment has been received." : "Thank you. Your payment is being processed; we will let you know when it arrives.";
  return redirectTo(`${dest}${sep}ok=${encodeURIComponent(msg)}`);
}

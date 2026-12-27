import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirectTo } from "@/lib/http";
import { siteUrl, stripe, StripeError } from "@/lib/stripe";

export const dynamic = "force-dynamic";

/** C13-09: Manage payment — Stripe's billing page for card, bank account and past payments. */
export async function POST() {
  const user = await currentUser();
  if (!user) return redirectTo("/login");
  const d = await db();
  const me = await d.prepare("SELECT stripe_customer_id FROM users WHERE id = ?").bind(user.id).first<{ stripe_customer_id: string | null }>();
  if (!me?.stripe_customer_id) return redirectTo("/account?error=" + encodeURIComponent("You have no payments set up through Stripe."));
  try {
    const s = await stripe<{ url: string }>("POST", "billing_portal/sessions", { customer: me.stripe_customer_id, return_url: `${await siteUrl()}/account`, locale: "en" });
    return redirectTo(s.url);
  } catch (e) {
    if (e instanceof StripeError) return redirectTo("/account?error=" + encodeURIComponent(`The billing page could not be opened: ${e.message}`));
    throw e;
  }
}

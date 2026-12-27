import { acceptTerms } from "@/lib/terms-accept";
import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { bill, materials } from "@/lib/bill";
import { CHARGE_WORDS, type ChargeKind } from "@/lib/charges";
import { db, now, ulid } from "@/lib/db";
import { redirectTo, str } from "@/lib/http";
import { loadJob } from "@/lib/jobview";
import { rates } from "@/lib/rates";
import { cents, customerFor, siteUrl, stripe, StripeError } from "@/lib/stripe";

export const dynamic = "force-dynamic";

type Session = { id: string; url: string | null; status: string; amount_total: number | null };

/**
 * Open Stripe's hosted page (X-15):
 *   membership — C5-10: monthly, SEPA Direct Debit first, card second.
 *   bill       — C14-10: Pay now on a Completed job, the bill after credit.
 *   charge     — C14-14: Pay now on a charge left to pay.
 * Bills and charges use the payment methods switched on in Stripe (card,
 * MB WAY, Apple Pay, Google Pay).
 */
export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");
  const form = await req.formData();
  const kind = str(form.get("kind"));
  const site = await siteUrl();
  const d = await db();
  const fail = (path: string, m: string) => redirectTo(`${path}${path.includes("?") ? "&" : "?"}error=${encodeURIComponent(m)}`);

  try {
    if (kind === "membership") {
      const from = str(form.get("from")) === "account" ? "account" : "join";
      const back = from === "join" ? "/join?step=4" : "/account";
      if (user.role !== "client") return fail(back, "Staff accounts cannot join the membership.");
      // X-19: continuing to the membership payment accepts the current terms.
      await acceptTerms(user, "membership");
      if (user.is_member) return redirectTo(from === "join" ? "/dashboard?welcome=1" : "/account");
      const r = await rates();
      const me = await d.prepare("SELECT stripe_customer_id FROM users WHERE id = ?").bind(user.id).first<{ stripe_customer_id: string | null }>();
      const customer = await customerFor({ id: user.id, email: user.email, name: user.name, stripe_customer_id: me?.stripe_customer_id });
      const s = await stripe<Session>("POST", "checkout/sessions", {
        mode: "subscription",
        customer,
        client_reference_id: user.id,
        payment_method_types: ["sepa_debit", "card"],
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: "eur",
              unit_amount: cents(r.membershipPriceEur),
              recurring: { interval: "month" },
              product_data: { name: "Solvo Plus" },
            },
          },
        ],
        metadata: { user_id: user.id, kind: "membership" },
        subscription_data: { metadata: { user_id: user.id } },
        success_url: `${site}/api/stripe/return?session_id={CHECKOUT_SESSION_ID}&to=${from}`,
        cancel_url: `${site}${back}`,
        locale: "en",
      });
      return redirectTo(s.url!);
    }

    if (kind === "bill") {
      const jobId = str(form.get("job_id"));
      const back = `/jobs/${jobId}`;
      const full = await loadJob(jobId, { forClient: true });
      if (!full || full.job.user_id !== user.id) return redirectTo("/jobs");
      if (full.job.status !== "Completed") return fail(back, "This job is not waiting for payment.");
      const due = bill(full, await materials(jobId)).due;
      if (due <= 0) return fail(back, "There is nothing to pay on this job.");
      return payment(user, { kind: "bill", jobId, chargeId: null, amount: due, name: `Solvo job ${full.job.name}`, back });
    }

    if (kind === "charge") {
      const chargeId = str(form.get("charge_id"));
      const c = await d.prepare("SELECT id, user_id, job_id, kind, due_eur, status FROM charges WHERE id = ?").bind(chargeId).first<{ id: string; user_id: string; job_id: string | null; kind: ChargeKind; due_eur: number; status: string }>();
      if (!c || c.user_id !== user.id) return redirectTo("/jobs");
      const back = c.job_id ? `/jobs/${c.job_id}` : "/jobs";
      if (c.status !== "due" || c.due_eur <= 0) return fail(back, "This charge is not waiting for payment.");
      return payment(user, { kind: "charge", jobId: c.job_id, chargeId: c.id, amount: c.due_eur, name: `Solvo: ${CHARGE_WORDS[c.kind]}`, back });
    }
  } catch (e) {
    if (e instanceof StripeError) return fail(kind === "membership" ? (str(form.get("from")) === "account" ? "/account" : "/join?step=4") : "/jobs", `Payment could not be started: ${e.message}`);
    throw e;
  }
  return redirectTo("/dashboard");

  async function payment(
    u: NonNullable<Awaited<ReturnType<typeof currentUser>>>,
    p: { kind: "bill" | "charge"; jobId: string | null; chargeId: string | null; amount: number; name: string; back: string },
  ) {
    // Reuse a page already opened for the same amount, so two tabs cannot become two payments.
    const open = await d
      .prepare(
        `SELECT stripe_session_id FROM payments WHERE user_id = ? AND kind = ? AND COALESCE(job_id,'') = ? AND COALESCE(charge_id,'') = ?
           AND amount_eur = ? AND status IN ('open','processing') AND created_at > ? ORDER BY created_at DESC LIMIT 1`,
      )
      .bind(u.id, p.kind, p.jobId ?? "", p.chargeId ?? "", p.amount, now() - 23 * 3600)
      .first<{ stripe_session_id: string }>();
    if (open?.stripe_session_id) {
      const s = await stripe<Session>("GET", `checkout/sessions/${open.stripe_session_id}`);
      if (s.status === "open" && s.url) return redirectTo(s.url);
      if (s.status === "complete") return redirectTo(`${p.back}?ok=${encodeURIComponent("Your payment is being processed.")}`);
    }
    const me = await d.prepare("SELECT stripe_customer_id FROM users WHERE id = ?").bind(u.id).first<{ stripe_customer_id: string | null }>();
    const customer = await customerFor({ id: u.id, email: u.email, name: u.name, stripe_customer_id: me?.stripe_customer_id });
    const id = ulid();
    const s = await stripe<Session>(
      "POST",
      "checkout/sessions",
      {
        mode: "payment",
        customer,
        client_reference_id: u.id,
        line_items: [{ quantity: 1, price_data: { currency: "eur", unit_amount: cents(p.amount), product_data: { name: p.name } } }],
        metadata: { payment_id: id, user_id: u.id, kind: p.kind },
        payment_intent_data: { metadata: { payment_id: id, user_id: u.id } },
        success_url: `${site}/api/stripe/return?session_id={CHECKOUT_SESSION_ID}&to=${encodeURIComponent(p.back)}`,
        cancel_url: `${site}${p.back}`,
        locale: "en",
      },
      `payment-${id}`,
    );
    await d
      .prepare("INSERT INTO payments (id, user_id, job_id, charge_id, kind, amount_eur, stripe_session_id) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(id, u.id, p.jobId, p.chargeId, p.kind, p.amount, s.id)
      .run();
    return redirectTo(s.url!);
  }
}

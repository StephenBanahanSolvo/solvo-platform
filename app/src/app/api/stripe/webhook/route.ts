import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { invoiceFailed, invoicePaid, paymentNotMade, subscriptionChanged, syncSession, type CheckoutSession } from "@/lib/payments";
import { stripeSecrets, verifyWebhook } from "@/lib/stripe";

export const dynamic = "force-dynamic";

/**
 * X-15: Stripe's signed notifications. Anything that does not verify is
 * refused. Each event is acted on once (stripe_events); the handlers are
 * idempotent as well, so a failure part-way can safely be retried by Stripe.
 */
export async function POST(req: NextRequest) {
  const { STRIPE_WEBHOOK_SECRET: secret } = await stripeSecrets();
  if (!secret) return new Response("not configured", { status: 503 });
  const raw = await req.text();
  if (!(await verifyWebhook(raw, req.headers.get("stripe-signature"), secret))) return new Response("bad signature", { status: 400 });
  const event = JSON.parse(raw) as { id: string; type: string; data: { object: Record<string, unknown> & { id: string } } };
  const d = await db();
  if (await d.prepare("SELECT 1 FROM stripe_events WHERE id = ?").bind(event.id).first()) return Response.json({ received: true, duplicate: true });

  const o = event.data.object;
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
      await syncSession(o as unknown as CheckoutSession);
      break;
    case "checkout.session.async_payment_failed":
      await paymentNotMade(o.id, "failed");
      break;
    case "checkout.session.expired":
      await paymentNotMade(o.id, "expired");
      break;
    case "invoice.paid":
      await invoicePaid(o as never);
      break;
    case "invoice.payment_failed":
      await invoiceFailed(o as never);
      break;
    case "customer.subscription.updated":
      await subscriptionChanged(o as never, false);
      break;
    case "customer.subscription.deleted":
      await subscriptionChanged(o as never, true);
      break;
  }
  await d.prepare("INSERT OR IGNORE INTO stripe_events (id, type) VALUES (?, ?)").bind(event.id, event.type).run();
  return Response.json({ received: true });
}

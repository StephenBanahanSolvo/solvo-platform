import { auditStmt } from "./audit";
import { CHARGE_WORDS, type ChargeKind } from "./charges";
import { db, now } from "./db";
import { transition, TransitionError } from "./jobs";
import { creditForInvoice, endMembership, startStripeMembership, type PaymentRow } from "./membership";
import { notify } from "./notify";
import { eurExact } from "./rates";
import { stripe } from "./stripe";

/**
 * What the app does with what Stripe tells it (X-15). Everything here is
 * safe to run twice: the webhook may repeat an event, and the return page
 * runs the same sync so the client sees the result without waiting for it.
 */

type Obj = Record<string, unknown> & { id: string };
export type CheckoutSession = Obj & {
  mode: "subscription" | "payment" | "setup";
  status: "open" | "complete" | "expired";
  payment_status: "paid" | "unpaid" | "no_payment_required";
  customer: string | null;
  subscription: string | null;
  invoice: string | null;
  payment_intent: string | null;
  metadata: Record<string, string> | null;
};
type Subscription = Obj & {
  customer: string;
  status: string;
  cancel_at_period_end: boolean;
  cancel_at: number | null;
  metadata: Record<string, string> | null;
  items: { data: { current_period_end?: number }[] };
};
type Invoice = Obj & { customer: string; billing_reason: string | null; attempt_count?: number; next_payment_attempt?: number | null };

async function userByCustomer(customer: string | null | undefined, metaUserId?: string | null) {
  const d = await db();
  if (metaUserId) {
    const u = await d.prepare("SELECT id, name, email, is_member, membership_source, stripe_subscription_id, stripe_sub_status FROM users WHERE id = ?").bind(metaUserId).first<U>();
    if (u) return u;
  }
  if (!customer) return null;
  return d.prepare("SELECT id, name, email, is_member, membership_source, stripe_subscription_id, stripe_sub_status FROM users WHERE stripe_customer_id = ?").bind(customer).first<U>();
}
type U = { id: string; name: string | null; email: string; is_member: number; membership_source: string | null; stripe_subscription_id: string | null; stripe_sub_status: string | null };

/** C5-10, C14-10, C14-14: a finished Checkout. */
export async function syncSession(s: CheckoutSession): Promise<void> {
  if (s.status !== "complete") return;
  if (s.mode === "subscription") {
    const u = await userByCustomer(s.customer, s.metadata?.user_id);
    if (!u || !s.subscription || !s.customer) return;
    await startStripeMembership(u.id, s.customer, s.subscription, "active");
    if (s.invoice) await creditForInvoice(u.id, s.invoice);
    return;
  }
  if (s.mode !== "payment") return;
  const d = await db();
  const p = await d.prepare("SELECT * FROM payments WHERE stripe_session_id = ?").bind(s.id).first<PaymentRow>();
  if (!p) return;
  if (s.payment_status === "paid") await paymentSucceeded(p, s.payment_intent);
  else await d.prepare("UPDATE payments SET status = 'processing', stripe_payment_intent = ?, updated_at = ? WHERE id = ? AND status = 'open'").bind(s.payment_intent, now(), p.id).run();
}

async function paymentSucceeded(p: PaymentRow, intent: string | null): Promise<void> {
  const d = await db();
  const t = now();
  const won = await d
    .prepare("UPDATE payments SET status = 'paid', paid_at = ?, stripe_payment_intent = COALESCE(?, stripe_payment_intent), updated_at = ? WHERE id = ? AND status <> 'paid'")
    .bind(t, intent, t, p.id)
    .run();
  if (!won.meta.changes) return;
  const who = await d.prepare("SELECT name, email FROM users WHERE id = ?").bind(p.user_id).first<{ name: string | null; email: string }>();
  const client = who?.name ?? who?.email ?? "A client";

  if (p.kind === "bill" && p.job_id) {
    const job = await d.prepare("SELECT name FROM jobs WHERE id = ?").bind(p.job_id).first<{ name: string }>();
    try {
      await transition({
        jobId: p.job_id,
        from: "Completed",
        to: "Paid",
        by: "system",
        user: null,
        set: { paid_at: t, paid_method: "Stripe" },
        note: `Paid with Pay now, ${eurExact(p.amount_eur)} (C14-10)`,
      });
    } catch (e) {
      if (!(e instanceof TransitionError)) throw e;
      // Already marked paid by hand: the client has paid twice.
      await notify({ kind: "office" }, {
        kind: "payment",
        title: `Check payment — ${job?.name ?? p.job_id}`,
        body: `${client} paid ${eurExact(p.amount_eur)} with Pay now, but the job was no longer awaiting payment. It may have been paid twice: refund in Stripe if so.`,
        link: `/admin/jobs/${p.job_id}`,
        jobId: p.job_id,
      });
      return;
    }
    await notify({ kind: "client", userId: p.user_id }, {
      kind: "paid",
      title: `Payment received — ${job?.name ?? ""}`,
      body: `Thank you. We have received your payment of ${eurExact(p.amount_eur)} for ${job?.name ?? "your job"}. The receipt will be added to the job page.`,
      link: `/jobs/${p.job_id}`,
      jobId: p.job_id,
    });
    await notify({ kind: "office" }, {
      kind: "payment",
      title: `Paid with Pay now — ${job?.name ?? ""}`,
      body: `${client} paid ${eurExact(p.amount_eur)} through Stripe. The job is now Paid: upload the receipt PDF (A6-10).`,
      link: `/admin/jobs/${p.job_id}#paid`,
      jobId: p.job_id,
    });
    return;
  }

  if (p.kind === "charge" && p.charge_id) {
    const c = await d.prepare("SELECT kind, job_id FROM charges WHERE id = ?").bind(p.charge_id).first<{ kind: ChargeKind; job_id: string | null }>();
    const res = await d.prepare("UPDATE charges SET status = 'collected', settled_at = ?, updated_at = ? WHERE id = ? AND status = 'due'").bind(t, t, p.charge_id).run();
    await d.batch([await auditStmt(null, "charge", p.charge_id, "charge:paid_stripe", { amount: p.amount_eur })]);
    const what = c ? CHARGE_WORDS[c.kind] : "Charge";
    await notify({ kind: "client", userId: p.user_id }, {
      kind: "paid",
      title: `Payment received — ${what}`,
      body: `Thank you. We have received your payment of ${eurExact(p.amount_eur)}.`,
      link: c?.job_id ? `/jobs/${c.job_id}#charges` : "/jobs",
      jobId: c?.job_id ?? null,
    });
    await notify({ kind: "office" }, {
      kind: "payment",
      title: `Charge paid with Pay now — ${client}`,
      body: res.meta.changes
        ? `${client} paid ${eurExact(p.amount_eur)} for: ${what}.`
        : `${client} paid ${eurExact(p.amount_eur)} for: ${what}, but the charge was no longer due. Refund in Stripe if it was paid twice.`,
      link: c?.job_id ? `/admin/jobs/${c.job_id}#charges` : `/admin/users/${p.user_id}`,
      jobId: c?.job_id ?? null,
    });
  }
}

/** A Pay now payment that failed after the page (a slow method) or was left unfinished. */
export async function paymentNotMade(sessionId: string, status: "failed" | "expired"): Promise<void> {
  const d = await db();
  const p = await d.prepare("SELECT * FROM payments WHERE stripe_session_id = ?").bind(sessionId).first<PaymentRow>();
  if (!p) return;
  const r = await d.prepare("UPDATE payments SET status = ?, updated_at = ? WHERE id = ? AND status IN ('open','processing')").bind(status, now(), p.id).run();
  if (r.meta.changes && status === "failed")
    await notify({ kind: "client", userId: p.user_id }, {
      kind: "payment",
      title: "Your payment did not go through",
      body: `Your payment of ${eurExact(p.amount_eur)} did not go through. Nothing was taken. You can try again with Pay now.`,
      link: p.job_id ? `/jobs/${p.job_id}` : "/jobs",
      jobId: p.job_id,
    });
}

/** BR-53: a monthly payment arrived. */
export async function invoicePaid(inv: Invoice): Promise<void> {
  const u = await userByCustomer(inv.customer);
  if (!u || !u.is_member || u.membership_source !== "stripe") return;
  await creditForInvoice(u.id, inv.id);
  const d = await db();
  await d.prepare("UPDATE users SET stripe_sub_status = 'active', updated_at = ? WHERE id = ? AND stripe_sub_status = 'past_due'").bind(now(), u.id).run();
}

/** C5-10, BR-53: a membership payment failed. */
export async function invoiceFailed(inv: Invoice): Promise<void> {
  const u = await userByCustomer(inv.customer);
  if (!u) return;
  const d = await db();
  if (inv.billing_reason === "subscription_create") {
    // C5-10: the first direct debit failed — the membership stops now.
    if (u.stripe_subscription_id) {
      try {
        await stripe("DELETE", `subscriptions/${u.stripe_subscription_id}`);
      } catch {
        /* already cancelled */
      }
    }
    await d.prepare("UPDATE users SET stripe_sub_status = 'canceled', updated_at = ? WHERE id = ?").bind(now(), u.id).run();
    await endMembership(u.id, null, "The first membership payment failed (C5-10)", {
      tellClient:
        "Your first Solvo Plus payment did not go through, so Solvo Plus has been stopped and its credit removed. Your Solvo Free account stays open. You can join again from Account and settings.",
    });
    return;
  }
  if (!u.is_member) return;
  const r = await d.prepare("UPDATE users SET stripe_sub_status = 'past_due', updated_at = ? WHERE id = ? AND COALESCE(stripe_sub_status, '') <> 'past_due'").bind(now(), u.id).run();
  if (!r.meta.changes) return;
  await notify({ kind: "client", userId: u.id }, {
    kind: "membership",
    title: "Your Solvo Plus payment did not go through",
    body: "This month's Solvo Plus payment failed. Stripe will try again over the next days. To avoid losing Solvo Plus, check your card or bank account under Manage payment.",
    link: "/account",
    urgent: true,
  });
  await notify({ kind: "office" }, {
    kind: "membership",
    title: `Solvo Plus payment failing — ${u.name ?? u.email}`,
    body: `A monthly payment failed; Stripe is retrying. If it is still unpaid when the retries end, Solvo Plus ends (BR-53).`,
    link: `/admin/users/${u.id}`,
    aboutUserId: u.id,
  });
}

/** C13-08, BR-53: Stripe's view of the subscription changed. */
export async function subscriptionChanged(sub: Subscription, deleted: boolean): Promise<void> {
  const u = await userByCustomer(sub.customer, sub.metadata?.user_id);
  if (!u) return;
  const d = await db();
  // Only the subscription the member is on counts; an older one ending changes nothing.
  if (u.stripe_subscription_id && u.stripe_subscription_id !== sub.id) return;
  const ended = deleted || ["canceled", "unpaid", "incomplete_expired"].includes(sub.status);
  const periodEnd = sub.items?.data?.[0]?.current_period_end ?? null;
  const endsAt = !ended && sub.cancel_at_period_end ? (sub.cancel_at ?? periodEnd) : null;
  await d
    .prepare("UPDATE users SET stripe_sub_status = ?, membership_ends_at = ?, updated_at = ? WHERE id = ?")
    .bind(deleted ? "canceled" : sub.status, endsAt, now(), u.id)
    .run();
  if (!ended || !u.is_member || u.membership_source !== "stripe") return;
  if (sub.status === "unpaid" && !deleted) {
    try {
      await stripe("DELETE", `subscriptions/${sub.id}`);
    } catch {
      /* already cancelled */
    }
  }
  const failing = sub.status === "unpaid" || sub.status === "past_due" || u.stripe_sub_status === "past_due";
  await endMembership(u.id, null, failing ? "Membership payments failed after Stripe's retries (BR-53)" : "Membership ended at the end of the paid month (C13-08)", {
    tellClient: failing
      ? "Your Solvo Plus payment could not be collected after several tries, so Solvo Plus has ended and its unused credit has been forfeited. Your Solvo Free account stays open, and you can join again at any time."
      : "Your Solvo Plus membership has ended, as you asked. Your Solvo Free account stays open, with your history, photos and documents, and you can join again at any time.",
  });
}

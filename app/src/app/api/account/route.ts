import { NextRequest } from "next/server";
import { currentUser, hashPassword, verifyPassword } from "@/lib/auth";
import { auditStmt } from "@/lib/audit";
import { addMonths } from "@/lib/credit-core";
import { takeStmt } from "@/lib/credit";
import { db, now, setting, ulid } from "@/lib/db";
import { redirectTo, str } from "@/lib/http";
import { notify } from "@/lib/notify";
import { eurExact } from "@/lib/rates";
import { formatDay } from "@/lib/availability";
import { stripe, StripeError } from "@/lib/stripe";

export const dynamic = "force-dynamic";

/** C13: the member's own settings. Every action is about the signed-in person only. */
export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");
  const form = await req.formData();
  const action = str(form.get("action"));
  const go = (k: "ok" | "error", m: string) =>
    redirectTo(`/account?${k}=${encodeURIComponent(m)}${action ? `&open=${encodeURIComponent(action)}` : ""}`);
  const d = await db();
  const t = now();

  switch (action) {
    case "notifications": {
      await d.prepare("UPDATE users SET email_notifications = ?, updated_at = ? WHERE id = ?").bind(str(form.get("email")) === "1" ? 1 : 0, t, user.id).run();
      return go("ok", "Saved.");
    }
    case "contact": {
      // C13-10: phone and the optional NIF for receipts.
      await d
        .prepare("UPDATE users SET phone = ?, nif = ?, updated_at = ? WHERE id = ?")
        .bind(str(form.get("phone")).slice(0, 40) || null, str(form.get("nif")).replace(/\s+/g, "").slice(0, 20) || null, t, user.id)
        .run();
      return go("ok", "Saved.");
    }
    case "property_add": {
      const address = str(form.get("address")).slice(0, 500);
      if (!address) return go("error", "Give the address.");
      await d
        .prepare("INSERT INTO properties (id, user_id, label, address_text, access_notes) VALUES (?, ?, ?, ?, ?)")
        .bind(ulid(), user.id, str(form.get("label")).slice(0, 60) || "Another property", address, str(form.get("access")).slice(0, 2000) || null)
        .run();
      return go("ok", "Property added.");
    }
    case "property_save": {
      const r = await d
        .prepare("UPDATE properties SET label = ?, address_text = ?, access_notes = ?, updated_at = ? WHERE id = ? AND user_id = ?")
        .bind(str(form.get("label")).slice(0, 60) || "Home", str(form.get("address")).slice(0, 500) || null, str(form.get("access")).slice(0, 2000) || null, t, str(form.get("property_id")), user.id)
        .run();
      return r.meta.changes ? go("ok", "Saved.") : go("error", "That property is not yours.");
    }
    case "password": {
      const row = await d.prepare("SELECT password_hash FROM users WHERE id = ?").bind(user.id).first<{ password_hash: string }>();
      if (!row || !(await verifyPassword(str(form.get("current")), row.password_hash))) return go("error", "Your current password was not right.");
      const next = str(form.get("next"));
      if (next.length < 10) return go("error", "Use at least 10 characters.");
      if (next !== str(form.get("next_confirm"))) return go("error", "The two new passwords did not match.");
      await d.batch([
        d.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?").bind(await hashPassword(next), t, user.id),
        await auditStmt(user, "user", user.id, "password"),
      ]);
      return go("ok", "Password changed.");
    }
    case "deletion": {
      await d.batch([
        d.prepare("UPDATE users SET deletion_requested_at = ?, updated_at = ? WHERE id = ? AND deletion_requested_at IS NULL").bind(t, t, user.id),
        await auditStmt(user, "user", user.id, "deletion:requested"),
      ]);
      await notify({ kind: "office" }, {
        kind: "deletion_request",
        title: `Data deletion requested — ${user.name ?? user.email}`,
        body: `${user.name ?? user.email} has asked for their personal data to be deleted (X-05). Carry it out from their record.`,
        link: `/admin/users/${user.id}`,
        aboutUserId: user.id,
      });
      return go("ok", "Sent. Solvo will delete your data and confirm by email.");
    }
    case "keep_membership": {
      // C13-08: undo a cancellation before the paid month ends.
      const me = await d.prepare("SELECT stripe_subscription_id, membership_source FROM users WHERE id = ?").bind(user.id).first<{ stripe_subscription_id: string | null; membership_source: string | null }>();
      if (!user.is_member || me?.membership_source !== "stripe" || !me.stripe_subscription_id) return go("error", "There is no cancellation to undo.");
      try {
        await stripe("POST", `subscriptions/${me.stripe_subscription_id}`, { cancel_at_period_end: false });
      } catch (e) {
        if (e instanceof StripeError) return go("error", e.message);
        throw e;
      }
      await d.batch([
        d.prepare("UPDATE users SET membership_ends_at = NULL, updated_at = ? WHERE id = ?").bind(t, user.id),
        await auditStmt(user, "user", user.id, "membership:kept", {}),
      ]);
      return go("ok", "Solvo Plus continues. The next monthly payment will be taken as usual.");
    }
    case "cancel_membership": {
      if (!user.is_member) return go("error", "You are not on Solvo Plus.");
      if (str(form.get("confirm")) !== "1") return go("error", "Tick the box to confirm.");
      const sub = await d.prepare("SELECT stripe_subscription_id, membership_source FROM users WHERE id = ?").bind(user.id).first<{ stripe_subscription_id: string | null; membership_source: string | null }>();
      if (sub?.membership_source === "stripe" && sub.stripe_subscription_id) {
        // C13-08: no further payments; the membership runs to the end of the month already paid.
        let endsAt: number | null = null;
        try {
          const s = await stripe<{ cancel_at: number | null; items: { data: { current_period_end?: number }[] } }>("POST", `subscriptions/${sub.stripe_subscription_id}`, { cancel_at_period_end: true });
          endsAt = s.cancel_at ?? s.items?.data?.[0]?.current_period_end ?? null;
        } catch (e) {
          if (e instanceof StripeError) return go("error", e.message);
          throw e;
        }
        await d.batch([
          d.prepare("UPDATE users SET membership_ends_at = ?, updated_at = ? WHERE id = ?").bind(endsAt, t, user.id),
          await auditStmt(user, "user", user.id, "membership:cancel_at_period_end", { ends_at: endsAt }),
        ]);
        await notify({ kind: "office" }, {
          kind: "membership_cancelled",
          title: `Solvo Plus cancelled — ${user.name ?? user.email}`,
          body: `${user.name ?? user.email} cancelled Solvo Plus. It ends${endsAt ? ` on ${formatDay(endsAt)}` : " at the end of the paid month"}; no further payments will be taken (C13-08).`,
          link: `/admin/users/${user.id}`,
          aboutUserId: user.id,
        });
        return go("ok", `Cancelled. No further payments will be taken, and Solvo Plus continues until ${endsAt ? formatDay(endsAt) : "the end of the month you have paid for"}.`);
      }
      const me = await d.prepare("SELECT member_since FROM users WHERE id = ?").bind(user.id).first<{ member_since: number | null }>();
      const months = await setting<number>("minimum_term_months", 1);
      if (me?.member_since && addMonths(me.member_since, months) > t) return go("error", "The minimum term has not ended yet.");
      // BR-24, C13-07: unused credit is forfeited.
      const forfeit = await takeStmt(user.id, Infinity, "forfeit", { by: user.id, reason: "Membership cancelled by the member (BR-24)" });
      await d.batch([
        d.prepare("UPDATE users SET is_member = 0, membership_requested_at = NULL, membership_source = NULL, updated_at = ? WHERE id = ?").bind(t, user.id),
        ...(forfeit.stmt ? [forfeit.stmt] : []),
        await auditStmt(user, "user", user.id, "membership:cancelled", { forfeited: forfeit.taken }),
      ]);
      await notify({ kind: "office" }, {
        kind: "membership_cancelled",
        title: `Solvo Plus cancelled — ${user.name ?? user.email}`,
        body: `${user.name ?? user.email} cancelled Solvo Plus.${forfeit.taken ? ` ${eurExact(forfeit.taken)} of credit was forfeited.` : ""} Stop their recurring payment if one is set up.`,
        link: `/admin/users/${user.id}`,
        aboutUserId: user.id,
      });
      return go("ok", "Solvo Plus is cancelled. You keep a Solvo Free account, with your history, photos and documents (BR-48).");
    }
  }
  return go("error", "Unknown action.");
}

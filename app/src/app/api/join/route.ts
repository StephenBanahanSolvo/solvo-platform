import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { auditStmt } from "@/lib/audit";
import { coord, coverage } from "@/lib/coverage";
import { db, now } from "@/lib/db";
import { redirectTo, str } from "@/lib/http";
import { notify } from "@/lib/notify";

export const dynamic = "force-dynamic";

/** C5 steps 2-4. Each step saves before moving, so Back never loses anything (C5-01). */
export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return redirectTo("/signup");
  const form = await req.formData();
  const step = Number(str(form.get("step")));
  const d = await db();
  const t = now();
  const go = (s: number, q = "") => redirectTo(`/join?step=${s}${q}`);
  const setStep = (s: number) => d.prepare("UPDATE users SET signup_step = MAX(signup_step, ?), updated_at = ? WHERE id = ?").bind(s, t, user.id).run();

  if (str(form.get("back")) === "1") return go(Math.max(2, step - 1));

  if (step === 2) {
    const address = str(form.get("address")).slice(0, 500);
    if (!address) return go(2, "&error=" + encodeURIComponent("Give the property's address."));
    const lat = coord(form.get("lat"), 90);
    const lng = coord(form.get("lng"), 180);
    const prop = await d.prepare("SELECT id FROM properties WHERE user_id = ? ORDER BY created_at LIMIT 1").bind(user.id).first<{ id: string }>();
    await d.batch([
      d.prepare("UPDATE users SET phone = ?, nif = ?, updated_at = ? WHERE id = ?").bind(str(form.get("phone")).slice(0, 40) || null, str(form.get("nif")).replace(/\s+/g, "").slice(0, 20) || null, t, user.id),
      prop
        ? d.prepare("UPDATE properties SET address_text = ?, access_notes = ?, lat = ?, lng = ?, updated_at = ? WHERE id = ?").bind(address, str(form.get("access")).slice(0, 2000) || null, lat, lng, t, prop.id)
        : d.prepare("INSERT INTO properties (id, user_id, label, address_text, access_notes, lat, lng) VALUES (lower(hex(randomblob(13))), ?, 'Home', ?, ?, ?, ?)").bind(user.id, address, str(form.get("access")).slice(0, 2000) || null, lat, lng),
    ]);
    // C5-04: outside the radius stops here (no waiting list in the MVP).
    const c = await coverage(lat, lng);
    if (c.status === "outside") return go(2, `&outside=${c.km}`);
    // C5-01: Account and Property done means the free account is set up; tell the office once.
    const first = (await d.prepare("SELECT signup_step FROM users WHERE id = ?").bind(user.id).first<{ signup_step: number }>())?.signup_step ?? 5;
    await setStep(3);
    if (first < 3) {
      await d.batch([await auditStmt(user, "user", user.id, "signup:free")]);
      await notify({ kind: "office" }, {
        kind: "signup",
        title: `New Solvo Free account — ${user.name ?? user.email}`,
        body: `${user.name ?? user.email}${user.client_code ? ` (${user.client_code})` : ""} created a Solvo Free account. Nothing to do unless they ask for work.\n\nAddress: ${address.split("\n")[0]}\nArea: ${c.status === "inside" ? `inside the radius (${c.km} km)` : "not located — check the address"}`,
        link: `/admin/users/${user.id}`,
        aboutUserId: user.id,
      });
    }
    return go(3);
  }
  if (step === 3) {
    // BR-48, C5: membership is optional. A free account finishes here.
    if (str(form.get("choice")) === "free") {
      await d.prepare("UPDATE users SET signup_step = 5, membership_requested_at = NULL, updated_at = ? WHERE id = ?").bind(t, user.id).run();
      return redirectTo("/dashboard?welcome=1");
    }
    await setStep(4);
    return go(4);
  }
  if (step === 4) {
    await d.batch([
      d.prepare("UPDATE users SET signup_step = 5, membership_requested_at = ?, updated_at = ? WHERE id = ?").bind(t, t, user.id),
      await auditStmt(user, "user", user.id, "signup:complete"),
    ]);
    const prop = await d.prepare("SELECT address_text, lat, lng FROM properties WHERE user_id = ? ORDER BY created_at LIMIT 1").bind(user.id).first<{ address_text: string | null; lat: number | null; lng: number | null }>();
    const c = await coverage(prop?.lat ?? null, prop?.lng ?? null);
    await notify({ kind: "office" }, {
      kind: "signup",
      title: `Solvo Plus request — ${user.name ?? user.email}`,
      body: `${user.name ?? user.email}${user.client_code ? ` (${user.client_code})` : ""} wants to join Solvo Plus and is waiting for you to arrange the first payment, then activate Solvo Plus.\n\nAddress: ${prop?.address_text ?? "—"}\nArea: ${c.status === "inside" ? `inside the radius (${c.km} km)` : "not located — check the address"}`,
      link: `/admin/users/${user.id}`,
      aboutUserId: user.id,
    });
    return redirectTo("/dashboard?welcome=1");
  }
  return go(2);
}

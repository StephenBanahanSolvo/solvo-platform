import { NextRequest } from "next/server";
import { db, now } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { redirectTo, str } from "@/lib/http";

export const dynamic = "force-dynamic";

const TEXT_FIELDS = [
  "address_text",
  "notes",
  "access_notes",
  "postcode",
  "heating",
  "water_heater",
] as const;

const NUM_FIELDS = ["year_built", "area_m2", "bedrooms", "bathrooms"] as const;

export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");

  const form = await req.formData();
  const d = await db();

  const prop = await d
    .prepare("SELECT id FROM properties WHERE user_id = ? ORDER BY created_at LIMIT 1")
    .bind(user.id)
    .first<{ id: string }>();
  if (!prop) return redirectTo("/dashboard");

  const sets: string[] = [];
  const vals: (string | number | null)[] = [];

  for (const f of TEXT_FIELDS) {
    sets.push(`${f} = ?`);
    vals.push(str(form.get(f)) || null);
  }
  for (const f of NUM_FIELDS) {
    const raw = str(form.get(f));
    const n = raw === "" ? null : Number(raw);
    sets.push(`${f} = ?`);
    vals.push(n !== null && Number.isFinite(n) ? n : null);
  }

  const type = str(form.get("type"));
  sets.push("type = ?");
  vals.push(["apartment", "house", "other"].includes(type) ? type : null);

  sets.push("updated_at = ?");
  vals.push(now());

  await d
    .prepare(`UPDATE properties SET ${sets.join(", ")} WHERE id = ?`)
    .bind(...vals, prop.id)
    .run();

  return redirectTo("/house?saved=1");
}

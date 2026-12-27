import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { isOwner } from "@/lib/authz";
import { auditStmt } from "@/lib/audit";
import { db, now } from "@/lib/db";
import { redirectTo, str } from "@/lib/http";
import { jobTypes, slugKey, type JobType, type Pricing } from "@/lib/jobtypes";

export const dynamic = "force-dynamic";

const PRICINGS: Pricing[] = ["handyman", "trade", "quote"];

/** A9-05 / BR-41 / BR-42: edit the job type list. Keys never change once made. */
export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");
  if (!isOwner(user)) return redirectTo("/admin?error=" + encodeURIComponent("Only the owner can change settings."));

  const form = await req.formData();
  const before = await jobTypes();
  const count = Math.min(Number(str(form.get("count"))) || 0, 100);
  const back = (q: string) => redirectTo(`/admin/settings?${q}&open=job-types#job-types`);

  const next: JobType[] = [];
  for (let i = 0; i < count; i++) {
    const key = str(form.get(`key_${i}`));
    const label = str(form.get(`label_${i}`)).slice(0, 40);
    const pricing = str(form.get(`pricing_${i}`)) as Pricing;
    if (!key) continue;
    if (str(form.get(`remove_${i}`)) === "1") continue;
    if (!label) return back("error=" + encodeURIComponent("Every job type needs a name."));
    if (!PRICINGS.includes(pricing)) return back("error=" + encodeURIComponent("Pick how each type is priced."));
    next.push({ key, label, pricing });
  }

  const newLabel = str(form.get("label_new")).slice(0, 40);
  if (newLabel) {
    const pricing = str(form.get("pricing_new")) as Pricing;
    let key = slugKey(newLabel) || "type";
    while (next.some((t) => t.key === key) || before.some((t) => t.key === key)) key += "-2";
    next.push({ key, label: newLabel, pricing: PRICINGS.includes(pricing) ? pricing : "quote" });
  }

  if (!next.length) return back("error=" + encodeURIComponent("Keep at least one job type."));
  const labels = next.map((t) => t.label.toLowerCase());
  if (new Set(labels).size !== labels.length)
    return back("error=" + encodeURIComponent("Two job types have the same name."));

  if (JSON.stringify(next) === JSON.stringify(before))
    return back("ok=" + encodeURIComponent("Nothing had changed."));

  const d = await db();
  await d.batch([
    d
      .prepare(
        `INSERT INTO settings (key, value, updated_at) VALUES ('job_types', ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      )
      .bind(JSON.stringify(next), now()),
    await auditStmt(user, "setting", "job_types", "update", { from: before, to: next }),
  ]);
  return back("ok=" + encodeURIComponent("Job types saved."));
}

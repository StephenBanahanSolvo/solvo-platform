import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { isOwner } from "@/lib/authz";
import { auditStmt } from "@/lib/audit";
import { db, now, settings } from "@/lib/db";
import { redirectTo, str } from "@/lib/http";
import { SETTING_GROUPS, parseSetting } from "@/lib/settings-schema";

export const dynamic = "force-dynamic";

/** A9-02/03/05: save one group of settings. Owner only; every change audited (A9-09). */
export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");
  if (!isOwner(user)) return redirectTo("/admin?error=" + encodeURIComponent("Only the owner can change settings."));

  const form = await req.formData();
  const group = SETTING_GROUPS.find((g) => g.id === str(form.get("group")));
  if (!group) return redirectTo("/admin/settings");

  const back = (q: string) => redirectTo(`/admin/settings?${q}&open=${group.id}#${group.id}`);
  const current = await settings();
  const changes: { key: string; from: unknown; to: unknown }[] = [];

  for (const def of group.items) {
    // Checkboxes post a hidden "0" then "1" when ticked; the last value wins.
    const all = form.getAll(def.key).map((v) => (typeof v === "string" ? v : ""));
    const raw = all.length ? all[all.length - 1] : null;
    const parsed = parseSetting(def, raw);
    if ("error" in parsed) return back("error=" + encodeURIComponent(parsed.error));
    if (JSON.stringify(parsed.value) !== JSON.stringify(current[def.key])) {
      changes.push({ key: def.key, from: current[def.key], to: parsed.value });
    }
  }

  if (!changes.length) return back("ok=" + encodeURIComponent("Nothing had changed."));

  const d = await db();
  const t = now();
  const stmts: D1PreparedStatement[] = [];
  for (const c of changes) {
    stmts.push(
      d
        .prepare(
          `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        )
        .bind(c.key, JSON.stringify(c.to), t),
    );
    stmts.push(await auditStmt(user, "setting", c.key, "update", { from: c.from, to: c.to }));
  }
  await d.batch(stmts);

  return back(
    "ok=" + encodeURIComponent(`Saved ${changes.length} change${changes.length === 1 ? "" : "s"} to ${group.title.toLowerCase()}.`),
  );
}

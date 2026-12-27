import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { auditStmt } from "@/lib/audit";
import { isOwner } from "@/lib/authz";
import { db, env, now } from "@/lib/db";
import { anonymiseClient } from "@/lib/anonymise";
import { redirectTo, str } from "@/lib/http";

export const dynamic = "force-dynamic";

/**
 * A9-08 / X-05: the GDPR deletion, by the owner on request. The work is
 * src/lib/anonymise.ts, shared with the inactive-account sweep (BR-52).
 * Confirmed and logged.
 */
export async function POST(req: NextRequest) {
  const me = await currentUser();
  if (!me) return redirectTo("/login");
  if (!isOwner(me)) return redirectTo("/admin?error=" + encodeURIComponent("Only the owner can delete a client's data."));
  const form = await req.formData();
  const id = str(form.get("user_id"));
  const back = (k: string, m: string) => redirectTo(`/admin/users/${id}?${k}=${encodeURIComponent(m)}#gdpr`);
  if (str(form.get("confirm")) !== "1") return back("error", "Tick the box to confirm.");
  const d = await db();
  const u = await d.prepare("SELECT id, email, client_code, role FROM users WHERE id = ?").bind(id).first<{ id: string; email: string; client_code: string | null; role: string }>();
  if (!u || u.role !== "client") return back("error", "Only a client's data can be deleted here.");

  const e = await env();
  const { files, statements } = await anonymiseClient(d, e.MEDIA, u, now());
  await d.batch([
    ...statements,
    await auditStmt(me, "user", id, "anonymised", { files }),
  ]);
  return back("ok", `Personal data deleted; ${files} file(s) removed. Financial records kept.`);
}

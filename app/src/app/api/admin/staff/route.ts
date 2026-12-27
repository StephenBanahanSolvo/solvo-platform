import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { isOwner } from "@/lib/authz";
import { auditStmt } from "@/lib/audit";
import { db, now } from "@/lib/db";
import { normaliseEmail, redirectTo, str } from "@/lib/http";

export const dynamic = "force-dynamic";

const ROLES = ["owner", "office", "technician", "client"] as const;

/** A9-01: change a person's role, or add an existing account to staff. Owner only. */
export async function POST(req: NextRequest) {
  const me = await currentUser();
  if (!me) return redirectTo("/login");
  if (!isOwner(me)) return redirectTo("/admin?error=" + encodeURIComponent("Only the owner can change roles."));

  const form = await req.formData();
  const back = (q: string) => redirectTo(`/admin/staff?${q}`);
  const role = str(form.get("staff_role")) as (typeof ROLES)[number];
  if (!ROLES.includes(role)) return back("error=" + encodeURIComponent("Pick a role."));
  const finance = str(form.get("finance_access")) === "1" ? 1 : 0;

  const d = await db();
  let target: { id: string; email: string; role: string; staff_role: string | null } | null;
  const email = normaliseEmail(form.get("email"));
  if (email) {
    target = await d
      .prepare("SELECT id, email, role, staff_role FROM users WHERE LOWER(email) = ?")
      .bind(email)
      .first();
    if (!target) return back("error=" + encodeURIComponent(`No account uses ${email}. Ask them to join first.`));
    if (role === "client") return back("error=" + encodeURIComponent("Pick a staff role."));
  } else {
    target = await d
      .prepare("SELECT id, email, role, staff_role FROM users WHERE id = ?")
      .bind(str(form.get("user_id")))
      .first();
    if (!target) return back("error=" + encodeURIComponent("That person no longer exists."));
  }
  if (target.id === me.id) return back("error=" + encodeURIComponent("You cannot change your own role."));

  // Never leave the business without an owner.
  const wasOwner = target.role === "admin" && (target.staff_role ?? "owner") === "owner";
  if (wasOwner && role !== "owner") {
    const owners = await d
      .prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND COALESCE(staff_role,'owner') = 'owner'")
      .first<{ n: number }>();
    if ((owners?.n ?? 0) <= 1) return back("error=" + encodeURIComponent("There must always be at least one owner."));
  }

  const stmt =
    role === "client"
      ? d
          .prepare("UPDATE users SET role = 'client', staff_role = NULL, finance_access = 0, updated_at = ? WHERE id = ?")
          .bind(now(), target.id)
      : d
          .prepare("UPDATE users SET role = 'admin', staff_role = ?, finance_access = ?, updated_at = ? WHERE id = ?")
          .bind(role, role === "office" ? finance : 0, now(), target.id);

  await d.batch([
    stmt,
    await auditStmt(me, "user", target.id, "role", {
      email: target.email,
      from: target.role === "admin" ? (target.staff_role ?? "owner") : "client",
      to: role,
      finance_access: role === "office" ? finance : undefined,
    }),
  ]);
  return back("ok=" + encodeURIComponent(`${target.email} is now ${role === "client" ? "a client account" : `${role}`}.`));
}

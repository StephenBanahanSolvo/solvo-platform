import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { isOffice } from "@/lib/authz";
import { db, now } from "@/lib/db";
import { redirectTo, safeReturnTo, str } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Mark an emergency tap handled, so it leaves the pinned list on A1. */
export async function POST(req: NextRequest) {
  const me = await currentUser();
  if (!me) return redirectTo("/login");
  if (!isOffice(me)) return redirectTo("/dashboard?denied=1");
  const form = await req.formData();
  const d = await db();
  await d.prepare("UPDATE emergency_contacts SET handled_at = ? WHERE id = ? AND handled_at IS NULL").bind(now(), str(form.get("id"))).run();
  return redirectTo(safeReturnTo(form.get("return_to"), "/admin"));
}

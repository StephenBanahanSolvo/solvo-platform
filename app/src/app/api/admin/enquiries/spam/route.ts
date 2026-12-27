import { NextRequest } from "next/server";
import { isOffice } from "@/lib/authz";
import { audit } from "@/lib/audit";
import { db, now } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { redirectTo, str } from "@/lib/http";

export const dynamic = "force-dynamic";

/** A3-10: mark an enquiry as spam, or clear it ("Not spam") back to the New list. */
export async function POST(req: NextRequest) {
  const me = await currentUser();
  if (!me) return redirectTo("/login");
  if (!isOffice(me)) return redirectTo("/dashboard?denied=1");
  const form = await req.formData();
  const id = str(form.get("enquiry_id"));
  const clear = str(form.get("action")) === "clear";
  const d = await db();
  await d
    .prepare("UPDATE enquiries SET spam_reason = ?, updated_at = ? WHERE id = ?")
    .bind(clear ? null : "Marked as spam by the office", now(), id)
    .run();
  await audit(me, "enquiry", id, clear ? "not_spam" : "spam");
  return redirectTo(`/admin/enquiries/${id}?ok=${encodeURIComponent(clear ? "Moved back to the enquiries list." : "Marked as spam.")}`);
}

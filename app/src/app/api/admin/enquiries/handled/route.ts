import { NextRequest } from "next/server";
import { isOffice } from "@/lib/authz";
import { db, now } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { redirectTo, safeReturnTo, str } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const admin = await currentUser();
  if (!admin) return redirectTo("/login");
  if (!isOffice(admin)) return redirectTo("/dashboard?denied=1");

  const form = await req.formData();
  const id = str(form.get("enquiry_id"));
  // "new" reopens one marked handled by mistake; absent means handled, which
  // is what every existing form posts.
  const reopen = str(form.get("status")) === "new";
  const back = safeReturnTo(form.get("return_to"), "/admin");

  const d = await db();
  await d
    .prepare(
      reopen
        ? "UPDATE enquiries SET status = 'new', handled_at = NULL, updated_at = ? WHERE id = ?"
        : "UPDATE enquiries SET status = 'handled', handled_at = ?, updated_at = ? WHERE id = ?",
    )
    .bind(...(reopen ? [now(), id] : [now(), now(), id]))
    .run();

  const sep = back.includes("?") ? "&" : "?";
  return redirectTo(
    back +
      sep +
      "ok=" +
      encodeURIComponent(
        reopen ? "Enquiry reopened." : "Enquiry marked as handled.",
      ),
  );
}

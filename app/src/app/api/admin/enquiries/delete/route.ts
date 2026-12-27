import { NextRequest } from "next/server";
import { isOffice } from "@/lib/authz";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { redirectTo, str } from "@/lib/http";
import { deleteEnquiries } from "@/lib/spam";

export const dynamic = "force-dynamic";

/** A3-10: delete one enquiry, or every enquiry under Spam ("all_spam"). */
export async function POST(req: NextRequest) {
  const me = await currentUser();
  if (!me) return redirectTo("/login");
  if (!isOffice(me)) return redirectTo("/dashboard?denied=1");
  const form = await req.formData();
  const back = str(form.get("from")) === "spam" ? "/admin/enquiries?status=spam" : "/admin/enquiries";
  let ids: string[];
  if (str(form.get("all_spam")) === "1") {
    const { results } = await (await db()).prepare("SELECT id FROM enquiries WHERE spam_reason IS NOT NULL").all<{ id: string }>();
    ids = (results ?? []).map((r) => r.id);
  } else {
    ids = [str(form.get("enquiry_id"))].filter(Boolean);
  }
  const n = await deleteEnquiries(ids);
  for (const id of ids) await audit(me, "enquiry", id, "delete");
  return redirectTo(`${back}${back.includes("?") ? "&" : "?"}ok=${encodeURIComponent(n === 1 ? "Enquiry deleted." : `${n} enquiries deleted.`)}`);
}

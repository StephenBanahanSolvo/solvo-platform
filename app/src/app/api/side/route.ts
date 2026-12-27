import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { isStaff } from "@/lib/authz";
import { redirectTo, str } from "@/lib/http";
import { SIDE_COOKIE, staffHome } from "@/lib/side";

export const dynamic = "force-dynamic";

/** B-27: switch a staff member between the admin side and their own client side. */
export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");
  if (!isStaff(user)) return redirectTo("/dashboard");
  const to = str((await req.formData()).get("to")) === "client" ? "client" : "staff";
  const res = await redirectTo(to === "client" ? "/dashboard" : staffHome(user));
  res.headers.append(
    "set-cookie",
    to === "client"
      ? `${SIDE_COOKIE}=client; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=31536000`
      : `${SIDE_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`,
  );
  return res;
}

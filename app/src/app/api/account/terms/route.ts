import { currentUser } from "@/lib/auth";
import { redirectTo } from "@/lib/http";
import { acceptTerms } from "@/lib/terms-accept";

export const dynamic = "force-dynamic";

/** X-19: the dashboard's "Accept the terms" button. */
export async function POST() {
  const user = await currentUser();
  if (!user) return redirectTo("/login");
  await acceptTerms(user, "dashboard");
  return redirectTo("/dashboard");
}

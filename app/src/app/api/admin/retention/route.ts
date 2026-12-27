import { NextRequest } from "next/server";
import { audit } from "@/lib/audit";
import { currentUser } from "@/lib/auth";
import { isOwner } from "@/lib/authz";
import { db, env, now } from "@/lib/db";
import { sendPlain } from "@/lib/email";
import { redirectTo } from "@/lib/http";
import { retentionSweep } from "@/lib/retention";

export const dynamic = "force-dynamic";

/**
 * BR-52: run the inactive-account sweep now (it also runs every morning).
 * Owner only. The sweep is idempotent, so running it twice changes nothing.
 */
export async function POST(_req: NextRequest) {
  const me = await currentUser();
  if (!me) return redirectTo("/login");
  if (!isOwner(me)) return redirectTo("/admin?error=" + encodeURIComponent("Only the owner can run this."));
  const e = await env();
  const r = await retentionSweep({
    db: await db(),
    media: e.MEDIA,
    siteUrl: e.SITE_URL,
    now: now(),
    send: async (to, subject, text, template, relatedId) => {
      await sendPlain({ to, subject, text, template, relatedId });
    },
  });
  await audit(me, "settings", null, "retention:run", r);
  return redirectTo(
    "/admin/settings?open=retention&ok=" + encodeURIComponent(`Unused accounts: ${r.warned} warned, ${r.reminded} reminded, ${r.deleted} deleted.`) + "#retention",
  );
}

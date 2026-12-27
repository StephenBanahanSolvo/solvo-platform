import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { db, now } from "@/lib/db";
import { redirectTo, str } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Mark the signed-in person's notifications as read: all of them, or one job's (B-25). */
export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");
  const jobId = str((await req.formData().catch(() => null))?.get("job_id") ?? null);
  const d = await db();
  if (jobId)
    await d.prepare("UPDATE notifications SET read_at = ?, updated_at = ? WHERE user_id = ? AND job_id = ? AND read_at IS NULL").bind(now(), now(), user.id, jobId).run();
  else await d.prepare("UPDATE notifications SET read_at = ?, updated_at = ? WHERE user_id = ? AND read_at IS NULL").bind(now(), now(), user.id).run();
  return redirectTo("/notifications");
}

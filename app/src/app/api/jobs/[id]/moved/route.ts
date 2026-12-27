import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { formatDateLong } from "@/lib/availability";
import { db, now, ulid } from "@/lib/db";
import { redirectTo } from "@/lib/http";
import { notify } from "@/lib/notify";

export const dynamic = "force-dynamic";

/**
 * C14-13, BR-47: the client accepts the new time of a booking that another
 * job's extension moved. Cancelling instead goes through the normal cancel
 * page, which knows a moved booking cancels at no charge.
 */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");
  const { id } = await params;
  const d = await db();
  const t = now();
  const job = await d
    .prepare("SELECT id, name, confirmed_start FROM jobs WHERE id = ? AND user_id = ? AND status = 'Confirmed' AND moved_at IS NOT NULL")
    .bind(id, user.id)
    .first<{ id: string; name: string; confirmed_start: number }>();
  if (!job) return redirectTo(`/jobs/${id}`);
  await d.batch([
    d.prepare("UPDATE jobs SET moved_from_start = NULL, moved_at = NULL, updated_at = ? WHERE id = ?").bind(t, id),
    d
      .prepare("INSERT INTO job_events (id, job_id, from_status, to_status, by_user_id, note) VALUES (?, ?, 'Confirmed', 'Confirmed', ?, 'Client accepted the new time (BR-47)')")
      .bind(ulid(), id, user.id),
  ]);
  await notify({ kind: "office" }, {
    kind: "moved_accepted",
    title: `New time accepted — ${job.name}`,
    body: `${user.name ?? user.email} accepted the new time for ${job.name}: ${formatDateLong(job.confirmed_start)}.`,
    link: `/admin/jobs/${id}`,
    jobId: id,
    email: false,
  });
  return redirectTo(`/jobs/${id}?ok=${encodeURIComponent("Thanks. The new time is confirmed.")}`);
}

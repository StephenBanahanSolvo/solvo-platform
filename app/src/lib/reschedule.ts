import { db, setting } from "@/lib/db";

/**
 * C14-04: a client can ask for a new time on a confirmed job a limited number
 * of times (3 at launch, setting `reschedule_requests_per_job`). The number is
 * never shown to the client; once it is used, the job page offers a message
 * to the office instead.
 */
export async function rescheduleRequestsLeft(jobId: string): Promise<number> {
  const limit = Number(await setting<number>("reschedule_requests_per_job", 3));
  const max = Number.isFinite(limit) && limit >= 0 ? limit : 3;
  const row = await (await db())
    .prepare("SELECT COUNT(*) AS n FROM job_messages WHERE job_id = ? AND kind = 'reschedule_request'")
    .bind(jobId)
    .first<{ n: number }>();
  return Math.max(0, max - (row?.n ?? 0));
}

export const RESCHEDULE_USED_UP =
  "To change the time of this visit again, please send Solvo a message below.";

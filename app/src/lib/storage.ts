import { db, setting } from "./db";

/**
 * BR-21: a client's storage allowance and what they have used. Members get
 * client_quota_bytes (2 GB at launch), everyone else client_quota_free_bytes
 * (500 MB). Only what the client uploaded themselves counts: house media and
 * their own documents (both are media rows they own with a property). Staff
 * uploads have a staff owner, and saved resources have no file of their own,
 * so neither counts. A client over the limit keeps everything; uploads stop.
 */
export async function allowance(userId: string): Promise<{ quota: number; used: number; member: boolean }> {
  const d = await db();
  const [u, used, member, free] = await Promise.all([
    d.prepare("SELECT is_member FROM users WHERE id = ?").bind(userId).first<{ is_member: number }>(),
    d
      .prepare(
        `SELECT COALESCE(SUM(bytes),0) AS n FROM media
          WHERE owner_user_id = ? AND upload_state = 'complete' AND property_id IS NOT NULL`,
      )
      .bind(userId)
      .first<{ n: number }>(),
    setting<number>("client_quota_bytes", 2147483648),
    setting<number>("client_quota_free_bytes", 524288000),
  ]);
  const isMember = !!u?.is_member;
  return { quota: isMember ? member : free, used: used?.n ?? 0, member: isMember };
}

/** The message shown when an upload would go over the allowance. */
export function overAllowanceMessage(member: boolean): string {
  return member
    ? "That would go over your storage allowance. Delete something you no longer need, or ask us about more space."
    : "That would go over the Solvo Free storage allowance. Delete something you no longer need, or join Solvo Plus for more space.";
}

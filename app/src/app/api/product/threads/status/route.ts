import { NextRequest } from "next/server";
import { isOffice } from "@/lib/authz";
import { db, ulid, now } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { redirectTo, str } from "@/lib/http";

export const dynamic = "force-dynamic";

const ALLOWED = ["Open", "In progress", "Proposed", "Accepted", "Declined", "Done"];
const CLOSED = ["Accepted", "Declined", "Done"];

export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");
  if (!isOffice(user)) return redirectTo("/dashboard?denied=1");

  const form = await req.formData();
  const threadId = str(form.get("thread_id"));
  const status = str(form.get("status"));
  if (!ALLOWED.includes(status)) return redirectTo("/admin/product");

  const d = await db();
  const thread = await d
    .prepare("SELECT id, status FROM threads WHERE id = ?")
    .bind(threadId)
    .first<{ id: string; status: string }>();
  if (!thread) return redirectTo("/admin/product");

  await d
    .prepare(
      "UPDATE threads SET status = ?, closed_at = ?, last_post_at = ?, updated_at = ? WHERE id = ?",
    )
    .bind(status, CLOSED.includes(status) ? now() : null, now(), now(), threadId)
    .run();

  // A status change is part of the conversation, so it is recorded in it.
  // Otherwise "why is this Declined?" has no answer in the thread.
  await d
    .prepare(
      `INSERT INTO thread_messages (id, thread_id, author_id, author_name, author_kind, body)
       VALUES (?, ?, ?, ?, 'system', ?)`,
    )
    .bind(
      ulid(),
      threadId,
      user.id,
      user.name ?? user.email,
      `Status changed from **${thread.status}** to **${status}**.`,
    )
    .run();

  return redirectTo(
    `/admin/product/${threadId}?ok=${encodeURIComponent(`Marked ${status.toLowerCase()}.`)}`,
  );
}

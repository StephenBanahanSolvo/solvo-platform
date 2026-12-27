import { NextRequest } from "next/server";
import { isOffice } from "@/lib/authz";
import { db, ulid, now } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { formError, redirectTo, str } from "@/lib/http";
import { storeAttachments } from "@/lib/attachments";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");
  if (!isOffice(user)) return redirectTo("/dashboard?denied=1");

  const form = await req.formData();
  const threadId = str(form.get("thread_id"));
  const body = str(form.get("body"));
  const isProposal = str(form.get("is_proposal")) === "1";

  if (!body)
    return formError(`/admin/product/${threadId}`, "Write something first.");

  const d = await db();
  const thread = await d
    .prepare("SELECT id, status FROM threads WHERE id = ?")
    .bind(threadId)
    .first<{ id: string; status: string }>();
  if (!thread) return redirectTo("/admin/product");

  const messageId = ulid();
  await d
    .prepare(
      `INSERT INTO thread_messages (id, thread_id, author_id, author_name, author_kind, body, is_proposal)
       VALUES (?, ?, ?, ?, 'admin', ?, ?)`,
    )
    .bind(messageId, threadId, user.id, user.name ?? user.email, body, isProposal ? 1 : 0)
    .run();

  const files = form.getAll("files").filter((f): f is File => f instanceof File);
  const { stored, errors } = await storeAttachments(files, {
    threadId,
    messageId,
    userId: user.id,
  });

  // Posting a proposal is what moves a thread to awaiting-decision.
  const nextStatus = isProposal ? "Proposed" : thread.status;
  await d
    .prepare(
      "UPDATE threads SET last_post_at = ?, status = ?, updated_at = ? WHERE id = ?",
    )
    .bind(now(), nextStatus, now(), threadId)
    .run();

  const okMsg = encodeURIComponent(
    stored ? `Posted with ${stored} attachment${stored === 1 ? "" : "s"}.` : "Posted.",
  );
  const errMsg = errors.length ? `&error=${encodeURIComponent(errors.join(" "))}` : "";
  return redirectTo(`/admin/product/${threadId}?ok=${okMsg}${errMsg}`);
}

import { NextRequest } from "next/server";
import { isOffice } from "@/lib/authz";
import { db, ulid, now } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { formError, redirectTo, str } from "@/lib/http";
import { storeAttachments } from "@/lib/attachments";

export const dynamic = "force-dynamic";

const KINDS = ["feature", "change", "bug", "question"];
const PRIORITIES = ["Low", "Normal", "High"];

export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");
  if (!isOffice(user)) return redirectTo("/dashboard?denied=1");

  const form = await req.formData();
  const title = str(form.get("title"));
  const body = str(form.get("body"));
  const kind = str(form.get("kind"));
  const priority = str(form.get("priority"));

  if (!title) return formError("/admin/product", "Give the request a title.");
  if (!body) return formError("/admin/product", "Describe what you want.");

  const d = await db();

  // Highest existing number, not COUNT(*): deleting a thread would otherwise
  // make the next one reuse a reference and collide on the UNIQUE constraint.
  const seqRow = await d
    .prepare(
      "SELECT COALESCE(MAX(CAST(substr(ref, 4) AS INTEGER)), 0) AS n FROM threads",
    )
    .first<{ n: number }>();
  const ref = `PD-${String((seqRow?.n ?? 0) + 1).padStart(3, "0")}`;

  const threadId = ulid();
  await d
    .prepare(
      `INSERT INTO threads (id, ref, title, kind, status, priority, opened_by, opened_by_name, last_post_at)
       VALUES (?, ?, ?, ?, 'Open', ?, ?, ?, ?)`,
    )
    .bind(
      threadId,
      ref,
      title,
      KINDS.includes(kind) ? kind : "feature",
      PRIORITIES.includes(priority) ? priority : "Normal",
      user.id,
      user.name ?? user.email,
      now(),
    )
    .run();

  const messageId = ulid();
  await d
    .prepare(
      `INSERT INTO thread_messages (id, thread_id, author_id, author_name, author_kind, body)
       VALUES (?, ?, ?, ?, 'admin', ?)`,
    )
    .bind(messageId, threadId, user.id, user.name ?? user.email, body)
    .run();

  const files = form.getAll("files").filter((f): f is File => f instanceof File);
  const { stored, errors } = await storeAttachments(files, {
    threadId,
    messageId,
    userId: user.id,
  });

  const parts = [`${ref} opened.`];
  if (stored) parts.push(`${stored} attachment${stored === 1 ? "" : "s"} added.`);
  const okMsg = encodeURIComponent(parts.join(" "));
  const errMsg = errors.length ? `&error=${encodeURIComponent(errors.join(" "))}` : "";

  return redirectTo(`/admin/product/${threadId}?ok=${okMsg}${errMsg}`);
}

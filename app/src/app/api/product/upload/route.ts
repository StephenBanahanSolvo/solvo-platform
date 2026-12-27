import { peek } from "@/lib/stream";
import { NextRequest, NextResponse } from "next/server";
import { isOffice } from "@/lib/authz";
import { db, ulid, now, env } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import {
  classifyAttachment,
  looksLikePdf,
  ATTACH_TYPES_ERROR,
} from "@/lib/attachment-types";

export const dynamic = "force-dynamic";

const MAX_BYTES = 95 * 1024 * 1024;

/** Attach a screenshot, recording or PDF to the latest message in a thread. */
export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  if (!isOffice(user))
    return NextResponse.json({ error: "Admins only." }, { status: 403 });

  const threadId = req.headers.get("x-thread-id") ?? "";
  const fileName = decodeURIComponent(req.headers.get("x-file-name") ?? "file");
  const type = classifyAttachment(req.headers.get("content-type") ?? "", fileName);
  if (!type)
    return NextResponse.json(
      { error: ATTACH_TYPES_ERROR[0].toUpperCase() + ATTACH_TYPES_ERROR.slice(1) },
      { status: 415 },
    );
  const { kind, mime } = type;

  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > MAX_BYTES)
    return NextResponse.json(
      { error: "That file is too large (95 MB limit)." },
      { status: 413 },
    );

  const d = await db();
  const thread = await d
    .prepare("SELECT id FROM threads WHERE id = ?")
    .bind(threadId)
    .first<{ id: string }>();
  if (!thread)
    return NextResponse.json({ error: "Unknown thread." }, { status: 404 });

  // Attach to the newest message so it appears with the point being made.
  const lastMessage = await d
    .prepare(
      "SELECT id FROM thread_messages WHERE thread_id = ? ORDER BY created_at DESC LIMIT 1",
    )
    .bind(threadId)
    .first<{ id: string }>();

  const id = ulid();
  const safeName = fileName.replace(/[^A-Za-z0-9._-]/g, "_").slice(-80);
  const key = `pd/${threadId}/${id}-${safeName}`;

  await d
    .prepare(
      `INSERT INTO media (id, owner_user_id, thread_id, message_id, r2_key, kind, mime, caption, upload_state)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
    )
    .bind(id, user.id, threadId, lastMessage?.id ?? null, key, kind, mime, fileName)
    .run();

  try {
    const e = await env();
    if (!req.body) throw new Error("empty body");
    let source: ReadableStream<Uint8Array> = req.body;
    if (kind === "document") {
      const { head, rest } = await peek(source, 5);
      if (!looksLikePdf(head)) throw new Error("that is not a PDF, whatever its name says");
      source = rest;
    }
    let body: ReadableStream | ArrayBuffer;
    if (declared > 0) {
      const fixed = new FixedLengthStream(declared);
      void source.pipeTo(fixed.writable);
      body = fixed.readable;
    } else {
      body = await new Response(source).arrayBuffer();
    }
    const obj = await e.MEDIA.put(key, body, {
      httpMetadata: { contentType: mime },
    });
    await d
      .prepare(
        "UPDATE media SET upload_state = 'complete', bytes = ?, completed_at = ?, updated_at = ? WHERE id = ?",
      )
      .bind(obj?.size ?? declared, now(), now(), id)
      .run();
    await d
      .prepare("UPDATE threads SET last_post_at = ?, updated_at = ? WHERE id = ?")
      .bind(now(), now(), threadId)
      .run();
    return NextResponse.json({ id });
  } catch (err) {
    await d
      .prepare("UPDATE media SET upload_state = 'failed', updated_at = ? WHERE id = ?")
      .bind(now(), id)
      .run();
    return NextResponse.json(
      { error: `Upload failed: ${String((err as Error).message || err)}` },
      { status: 500 },
    );
  }
}

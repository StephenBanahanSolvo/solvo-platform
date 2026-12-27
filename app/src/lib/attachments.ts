import { db, ulid, now, env } from "./db";
import {
  classifyAttachment,
  looksLikePdf,
  ATTACH_TYPES_ERROR,
} from "./attachment-types";

/**
 * Store files submitted as part of an ordinary multipart form post.
 *
 * Buffered via arrayBuffer() rather than streamed, so each file is capped
 * tightly: the isolate has 128 MB and a form may carry several. Screenshots
 * and mock-ups are comfortably inside this. The streaming path
 * (FixedLengthStream) stays in /api/product/upload for the paste/drop
 * uploader, which handles one large file at a time.
 */
export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
export const MAX_ATTACHMENTS = 6;

export type AttachResult = { stored: number; errors: string[] };

export async function storeAttachments(
  files: File[],
  opts: { threadId: string; messageId: string; userId: string },
): Promise<AttachResult> {
  const errors: string[] = [];
  let stored = 0;

  const real = files.filter((f) => f && typeof f === "object" && f.size > 0);
  if (!real.length) return { stored: 0, errors };

  const d = await db();
  const e = await env();

  for (const file of real.slice(0, MAX_ATTACHMENTS)) {
    const type = classifyAttachment(file.type, file.name || "");
    if (!type) {
      errors.push(`${file.name}: ${ATTACH_TYPES_ERROR}`);
      continue;
    }
    const { kind, mime } = type;
    if (file.size > MAX_ATTACHMENT_BYTES) {
      errors.push(
        `${file.name} is ${(file.size / 1e6).toFixed(0)} MB; the limit for a form attachment is 25 MB.`,
      );
      continue;
    }

    const id = ulid();
    const safeName = (file.name || "attachment")
      .replace(/[^A-Za-z0-9._-]/g, "_")
      .slice(-80);
    const key = `pd/${opts.threadId}/${id}-${safeName}`;

    try {
      const buf = await file.arrayBuffer();
      if (kind === "document" && !looksLikePdf(new Uint8Array(buf.slice(0, 5)))) {
        errors.push(`${file.name}: that is not a PDF, whatever its name says.`);
        continue;
      }
      await e.MEDIA.put(key, buf, { httpMetadata: { contentType: mime } });
      await d
        .prepare(
          `INSERT INTO media
             (id, owner_user_id, thread_id, message_id, r2_key, kind, mime, bytes, caption, upload_state, completed_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'complete', ?)`,
        )
        .bind(
          id,
          opts.userId,
          opts.threadId,
          opts.messageId,
          key,
          kind,
          mime,
          buf.byteLength,
          file.name || null,
          now(),
        )
        .run();
      stored++;
    } catch (err) {
      errors.push(`${file.name}: ${String((err as Error).message || err)}`);
    }
  }

  if (real.length > MAX_ATTACHMENTS) {
    errors.push(
      `Only the first ${MAX_ATTACHMENTS} files were attached; add the rest in a reply.`,
    );
  }

  return { stored, errors };
}

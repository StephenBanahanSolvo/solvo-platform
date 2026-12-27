import { NextRequest, NextResponse } from "next/server";
import { db, ulid, now, env, setting } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { isStaff } from "@/lib/authz";
import { actorFor } from "@/lib/jobs";
import { allowance, overAllowanceMessage } from "@/lib/storage";

export const dynamic = "force-dynamic";

const MAX_BYTES = 95 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  let propertyId = req.headers.get("x-property-id") ?? "";
  const jobId = req.headers.get("x-job-id") || null;
  const tagHeader = req.headers.get("x-tag");
  const tag = tagHeader === "before" || tagHeader === "during" || tagHeader === "after" ? tagHeader : null;
  const hidden = req.headers.get("x-visible") === "0";
  // A6-11, A6-16: staff may flag Important as they upload.
  const importantFlag = req.headers.get("x-important") === "1";
  const mime = req.headers.get("content-type") ?? "application/octet-stream";
  const fileName = decodeURIComponent(req.headers.get("x-file-name") ?? "file");
  const duration = Number(req.headers.get("x-duration") ?? "") || null;
  const sectionId = req.headers.get("x-section-id") || null;
  const taskId = req.headers.get("x-task-id") || null;

  const kind = mime.startsWith("image/")
    ? "photo"
    : mime.startsWith("video/")
      ? "video"
      : mime.startsWith("audio/")
        ? "audio"
        : null;
  if (!kind) {
    return NextResponse.json(
      { error: "Only photos and videos can be uploaded." },
      { status: 415 },
    );
  }

  const d = await db();

  // Job media (C16-02, A6-05): the client on their own open job, or staff on
  // a job they may work on. The job's property is what the item is filed
  // under, so client job media counts against the client's allowance.
  let staffUpload = false;
  if (jobId) {
    const job = await d
      .prepare("SELECT id, user_id, property_id, status FROM jobs WHERE id = ?")
      .bind(jobId)
      .first<{ id: string; user_id: string; property_id: string | null; status: string }>();
    const actor = job ? await actorFor(user, job) : null;
    if (!job || !actor)
      return NextResponse.json({ error: "Unknown job." }, { status: 404 });
    const open =
      actor === "client"
        ? ["Draft", "Requested", "Proposed", "Confirmed"].includes(job.status)
        : !["Paid", "Cancelled"].includes(job.status);
    if (!open)
      return NextResponse.json({ error: "This job is closed to new files." }, { status: 409 });
    if (!job.property_id)
      return NextResponse.json({ error: "Choose the property for this job first." }, { status: 409 });
    propertyId = job.property_id;
    staffUpload = actor !== "client";
  }

  // The property must belong to the caller — unless staff are adding to a
  // job, in which case the job check above is the permission.
  const prop = staffUpload
    ? await d.prepare("SELECT id FROM properties WHERE id = ?").bind(propertyId).first<{ id: string }>()
    : await d
        .prepare("SELECT id FROM properties WHERE id = ? AND user_id = ?")
        .bind(propertyId, user.id)
        .first<{ id: string }>();
  if (!prop)
    return NextResponse.json({ error: "Unknown property." }, { status: 404 });

  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > MAX_BYTES)
    return NextResponse.json({ error: "That file is too large (95 MB limit)." }, { status: 413 });

  // Quota is derived from what is actually stored, not from a counter — and
  // only from HOUSE media. Product-development thread attachments live in the
  // same table under the same owner, and counting them here charged a PDF
  // posted to a thread against the homeowner's photo allowance.
  // BR-21: members and free accounts have different allowances (src/lib/storage.ts).
  // BR-37: staff job photos never count towards a client's allowance.
  if (!staffUpload && !isStaff(user)) {
    const a = await allowance(user.id);
    if (a.used + declared > a.quota) {
      return NextResponse.json({ error: overAllowanceMessage(a.member) }, { status: 507 });
    }
  }

  if (kind === "video") {
    const maxSeconds = await setting<number>("video_max_seconds", 60);
    if (duration && duration > maxSeconds + 1) {
      return NextResponse.json(
        { error: `Videos are limited to ${maxSeconds} seconds.` },
        { status: 413 },
      );
    }
  }

  // A section must belong to this property, or it is ignored.
  let validSectionId: string | null = null;
  if (sectionId && !jobId) {
    const sec = await d
      .prepare("SELECT id FROM sections WHERE id = ? AND property_id = ?")
      .bind(sectionId, prop.id)
      .first<{ id: string }>();
    validSectionId = sec?.id ?? null;
  }

  // C16-07, A6-15: a task must belong to this job, or it is ignored.
  let validTaskId: string | null = null;
  if (taskId && jobId) {
    const t = await d.prepare("SELECT id FROM job_tasks WHERE id = ? AND job_id = ?").bind(taskId, jobId).first<{ id: string }>();
    validTaskId = t?.id ?? null;
  }

  const id = ulid();
  const safeName = fileName.replace(/[^A-Za-z0-9._-]/g, "_").slice(-80);
  const key = jobId
    ? `u/${user.id}/j/${jobId}/${id}-${safeName}`
    : `u/${user.id}/p/${prop.id}/${id}-${safeName}`;

  // Row first, in 'pending': an object in R2 with no row is unfindable
  // rubbish, whereas a row with no object is visible and cleanable.
  await d
    .prepare(
      `INSERT INTO media (id, owner_user_id, property_id, section_id, job_id, task_id, r2_key, kind, mime, duration_s,
                          tag, client_visible, important, upload_state)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
    )
    .bind(
      id,
      user.id,
      prop.id,
      validSectionId,
      jobId,
      validTaskId,
      key,
      kind,
      mime,
      duration,
      staffUpload || isStaff(user) ? tag : null,
      staffUpload && hidden ? 0 : 1,
      isStaff(user) && importantFlag ? 1 : 0,
    )
    .run();

  try {
    const e = await env();
    if (!req.body) throw new Error("empty body");

    /**
     * R2.put refuses a stream of unknown length:
     *   "Provided readable stream must have a known length (request/response
     *    body or readable half of FixedLengthStream)"
     * A Next request body arrives without one, so declare it. FixedLengthStream
     * keeps this streaming — buffering via arrayBuffer() would put up to 95 MB
     * in an isolate limited to 128 MB.
     */
    let body: ReadableStream | ArrayBuffer;
    if (declared > 0) {
      const fixed = new FixedLengthStream(declared);
      // Not awaited: the pipe only completes as R2 consumes the readable half.
      void req.body.pipeTo(fixed.writable);
      body = fixed.readable;
    } else {
      body = await req.arrayBuffer();
    }

    const obj = await e.MEDIA.put(key, body, {
      httpMetadata: { contentType: mime },
    });
    await d
      .prepare(
        "UPDATE media SET upload_state = 'complete', bytes = ?, completed_at = ?, updated_at = ? WHERE id = ?",
      )
      .bind(obj?.size ?? declared ?? null, now(), now(), id)
      .run();
    return NextResponse.json({ id, bytes: obj?.size ?? declared });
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

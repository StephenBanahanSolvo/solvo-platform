import { NextRequest } from "next/server";
import { canSeeMedia } from "@/lib/authz";
import { db, env } from "@/lib/db";
import { currentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Serve a media object to whoever may see it (src/lib/authz.ts). Never public. */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await currentUser();
  if (!user) return new Response("Not signed in.", { status: 401 });

  const { id } = await params;
  const d = await db();
  const row = await d
    .prepare(
      "SELECT id, r2_key, mime, owner_user_id, caption, job_id, property_id, client_visible, kind FROM media WHERE id = ? AND upload_state = 'complete'",
    )
    .bind(id)
    .first<{
      id: string;
      r2_key: string;
      mime: string;
      owner_user_id: string;
      caption: string | null;
      job_id: string | null;
      property_id: string | null;
      client_visible: number | null;
      kind: string;
    }>();

  if (!row) return new Response("Not found.", { status: 404 });
  // The uploader, the office, the client whose job or house it is (unless a
  // staff photo is hidden from clients, BR-37), or an assigned technician.
  if (!(await canSeeMedia(user, row)))
    return new Response("Not found.", { status: 404 });

  const e = await env();
  const range = req.headers.get("range");
  const obj = await e.MEDIA.get(
    row.r2_key,
    range ? { range: req.headers } : undefined,
  );
  if (!obj) return new Response("Not found.", { status: 404 });

  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set("etag", obj.httpEtag);
  // Client media is private by definition: never in a shared cache. A short
  // browser cache (A5) stops a photo being fetched again on every page view.
  headers.set("cache-control", "private, max-age=300");
  headers.set("accept-ranges", "bytes");
  if (!headers.has("content-type")) headers.set("content-type", row.mime);
  headers.set("x-content-type-options", "nosniff");
  // Give PDFs their real name, whether opened in the browser or saved.
  if (row.mime === "application/pdf") {
    const name = (row.caption || "document.pdf").replace(/["\\\r\n]/g, "_");
    const how = req.nextUrl.searchParams.has("download") ? "attachment" : "inline";
    headers.set(
      "content-disposition",
      `${how}; filename="${name.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    );
  }
  // C10-07: Word and Excel always download, under their own name.
  else if (row.kind === "document" && !row.mime.startsWith("image/")) {
    const name = (row.caption || "document").replace(/["\\\r\n]/g, "_");
    headers.set(
      "content-disposition",
      `attachment; filename="${name.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    );
  }
  // C10-05: clients can download their photos and videos.
  else if (req.nextUrl.searchParams.has("download")) {
    const ext = (row.mime.split("/")[1] || "bin").replace(/[^a-z0-9]/gi, "").slice(0, 5);
    headers.set("content-disposition", `attachment; filename="solvo-${id}.${ext}"`);
  }

  const isPartial = range && "range" in obj && obj.range;
  if (isPartial) {
    const r = obj.range as { offset?: number; length?: number };
    const offset = r.offset ?? 0;
    const length = r.length ?? obj.size - offset;
    headers.set(
      "content-range",
      `bytes ${offset}-${offset + length - 1}/${obj.size}`,
    );
    return new Response(obj.body, { status: 206, headers });
  }

  return new Response(obj.body, { headers });
}

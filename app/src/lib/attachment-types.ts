/**
 * What may be attached to a product thread. Pure, so the client uploader can
 * share it with the two server upload paths.
 */

export const ATTACH_ACCEPT = "image/*,video/*,application/pdf,.pdf";

/**
 * What a thread attachment is, from its declared type — with the file name
 * as a fallback, because some browsers and drag sources send a PDF with an
 * empty type. Returns null for anything we do not attach.
 */
export function classifyAttachment(
  declaredMime: string,
  fileName: string,
): { kind: "photo" | "video" | "document"; mime: string } | null {
  const mime = declaredMime.toLowerCase();
  if (mime.startsWith("image/")) return { kind: "photo", mime: declaredMime };
  if (mime.startsWith("video/")) return { kind: "video", mime: declaredMime };
  if (
    mime === "application/pdf" ||
    ((mime === "" || mime === "application/octet-stream") &&
      /\.pdf$/i.test(fileName))
  )
    return { kind: "document", mime: "application/pdf" };
  return null;
}

/** A PDF starts with "%PDF-"; anything else claiming to be one is refused. */
export function looksLikePdf(head: Uint8Array): boolean {
  return (
    head.length >= 5 &&
    head[0] === 0x25 &&
    head[1] === 0x50 &&
    head[2] === 0x44 &&
    head[3] === 0x46 &&
    head[4] === 0x2d
  );
}

export const ATTACH_TYPES_ERROR = "only images, video and PDFs can be attached.";

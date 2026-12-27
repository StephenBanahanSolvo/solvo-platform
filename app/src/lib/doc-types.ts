/** Pure document constants and checks, shared by the server and DocumentUploader (C10-06, C10-07). */

export const DOC_TYPES = [
  { key: "quote", label: "Quote" },
  { key: "job_report", label: "Job report" },
  { key: "floor_plan", label: "Floor plan" },
  { key: "troubleshooting", label: "Troubleshooting" },
  { key: "how_to", label: "How to guide" },
  { key: "warranty", label: "Warranty or certificate" },
  { key: "manual", label: "Manual" },
  { key: "resource", label: "Saved resource" },
  { key: "other", label: "Other" },
] as const;
export type DocType = (typeof DOC_TYPES)[number]["key"];

/** Types a person can choose when uploading (job reports are derived, saved resources come from C21). */
export const UPLOAD_TYPES = DOC_TYPES.filter((t) => t.key !== "job_report" && t.key !== "resource");
export const isUploadType = (t: string): t is DocType => UPLOAD_TYPES.some((x) => x.key === t);
export const typeLabel = (t: string) => DOC_TYPES.find((x) => x.key === t)?.label ?? "Other";

export const DOC_ACCEPT =
  "application/pdf,.pdf,image/*,.doc,.docx,.xls,.xlsx,application/msword,application/vnd.ms-excel," +
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document," +
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.dxf,.dwg";

/** C10-10: drawing files, stored under these types so they always download. */
const DRAWING: Record<string, string> = { dxf: "application/dxf", dwg: "application/acad" };

const OFFICE: Record<string, string> = {
  doc: "application/msword",
  xls: "application/vnd.ms-excel",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

/**
 * C10-07: what a document file is, from its name and declared type, checked
 * against its first bytes. PDF must start %PDF-, .docx/.xlsx are zip files
 * (PK), .doc/.xls are OLE files (D0 CF 11 E0). Returns the mime to store, or
 * null when the file is not one we take. Pure.
 */
export function classifyDocument(declaredMime: string, fileName: string, head: Uint8Array): string | null {
  const mime = declaredMime.toLowerCase();
  const ext = (fileName.split(".").pop() ?? "").toLowerCase();
  const b = (i: number) => head[i];
  if (mime === "application/pdf" || ext === "pdf")
    return head.length >= 5 && b(0) === 0x25 && b(1) === 0x50 && b(2) === 0x44 && b(3) === 0x46 && b(4) === 0x2d ? "application/pdf" : null;
  if (mime.startsWith("image/") && /^image\/(jpeg|png|gif|webp|heic|heif|avif)$/.test(mime)) return mime;
  if (OFFICE[ext]) {
    const zip = b(0) === 0x50 && b(1) === 0x4b;
    const ole = b(0) === 0xd0 && b(1) === 0xcf && b(2) === 0x11 && b(3) === 0xe0;
    if ((ext.endsWith("x") && zip) || (!ext.endsWith("x") && ole)) return OFFICE[ext];
  }
  if (ext === "dwg") {
    // C10-10: every DWG starts "AC10" or "AC1" and a version digit.
    return head.length >= 4 && b(0) === 0x41 && b(1) === 0x43 && b(2) === 0x31 && b(3) >= 0x30 && b(3) <= 0x39 ? DRAWING.dwg : null;
  }
  if (ext === "dxf") {
    // C10-10: binary DXF starts "AutoCAD"; text DXF starts with a group code
    // (digits, after any spaces or line breaks).
    const text = new TextDecoder().decode(head);
    if (text.startsWith("AutoCAD")) return DRAWING.dxf;
    return /^[\s]*\d/.test(text) ? DRAWING.dxf : null;
  }
  return null;
}

/** C10-07: PDFs and images open in the app; Word, Excel and drawings (C10-10) download. */
export const opensInApp = (mime: string) => mime === "application/pdf" || mime.startsWith("image/");

export function sizeText(bytes: number | null): string {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

import { allowance } from "./storage";
import { db, setting } from "./db";

export type MediaRow = {
  id: string;
  kind: string;
  mime: string;
  caption: string | null;
  bytes: number | null;
  section_id: string | null;
  important: number;
};

export type SectionRow = { id: string; name: string; notes: string | null };

export type HouseData = {
  property: Record<string, string | number | null>;
  propertyId: string;
  sections: SectionRow[];
  media: MediaRow[];
  usedBytes: number;
  quota: number;
  maxSeconds: number;
};

/**
 * Everything the house profile is rendered from, for ONE user.
 *
 * Both the client's own /house and the admin's read-only view of it load
 * through here, so the two cannot drift apart: a field added to one appears
 * in the other.
 */
export async function loadHouse(userId: string): Promise<HouseData | null> {
  const d = await db();
  const p = await d
    .prepare(
      "SELECT * FROM properties WHERE user_id = ? ORDER BY created_at LIMIT 1",
    )
    .bind(userId)
    .first<Record<string, string | number | null>>();
  if (!p) return null;

  const propertyId = p.id as string;

  const [{ results: sections }, { results: media }, used] = await Promise.all([
    d
      .prepare(
        "SELECT id, name, notes FROM sections WHERE property_id = ? ORDER BY sort_order, created_at",
      )
      .bind(propertyId)
      .all<SectionRow>(),
    d
      .prepare(
        `SELECT id, kind, mime, caption, bytes, section_id, important FROM media
          WHERE property_id = ? AND upload_state = 'complete' AND job_id IS NULL
            AND kind IN ('photo','video')
          ORDER BY created_at DESC`,
      )
      .bind(propertyId)
      .all<MediaRow>(),
    d
      // House media only: thread attachments share this table and the same
      // owner, and including them made the profile report storage used while
      // every room on it said "No photos here yet".
      .prepare(
        `SELECT COALESCE(SUM(bytes),0) AS n FROM media
          WHERE owner_user_id = ? AND upload_state = 'complete'
            AND property_id IS NOT NULL AND thread_id IS NULL`,
      )
      .bind(userId)
      .first<{ n: number }>(),
  ]);

  return {
    property: p,
    propertyId,
    sections: sections ?? [],
    media: media ?? [],
    usedBytes: used?.n ?? 0,
    quota: (await allowance(userId)).quota,
    maxSeconds: await setting<number>("video_max_seconds", 60),
  };
}

/**
 * The "basics" grid, declared once.
 *
 * The editable form and the read-only view both render from this list, which
 * is what stops the admin's copy of the profile from quietly missing a field
 * somebody added to the form.
 */
export type BasicField = {
  key: string;
  label: string;
  kind: "text" | "number" | "select";
  min?: number;
  max?: number;
  options?: { value: string; label: string }[];
};

export const BASIC_FIELDS: BasicField[] = [
  { key: "postcode", label: "Postcode", kind: "text" },
  {
    key: "type",
    label: "Type",
    kind: "select",
    options: [
      { value: "", label: "Not sure" },
      { value: "apartment", label: "Apartment" },
      { value: "house", label: "House" },
      { value: "other", label: "Something else" },
    ],
  },
  { key: "year_built", label: "Year built", kind: "number", min: 1500, max: 2100 },
  { key: "area_m2", label: "Floor area (m²)", kind: "number", min: 0 },
  { key: "bedrooms", label: "Bedrooms", kind: "number", min: 0 },
  { key: "bathrooms", label: "Bathrooms", kind: "number", min: 0 },
  { key: "heating", label: "Heating", kind: "text" },
  { key: "water_heater", label: "Water heater", kind: "text" },
];

/** The long free-text blocks above the basics, also declared once. */
export const PROSE_FIELDS: { key: string; label: string; hint?: string; rows: number }[] = [
  { key: "address_text", label: "Address", rows: 3 },
  {
    key: "notes",
    label: "About the house",
    hint: "Age, what has been done to it, how it behaves in winter.",
    rows: 5,
  },
  {
    key: "access_notes",
    label: "Access notes",
    hint: "Parking, keys, gate codes, pets.",
    rows: 3,
  },
];

/** How a stored value is shown when it is being read rather than edited. */
export function displayValue(
  property: Record<string, string | number | null>,
  f: BasicField | { key: string; kind?: string },
): string | null {
  const raw = property[f.key];
  if (raw === null || raw === undefined || String(raw).trim() === "") return null;
  const s = String(raw);
  if ("options" in f && f.options) {
    return f.options.find((o) => o.value === s)?.label ?? s;
  }
  return s;
}

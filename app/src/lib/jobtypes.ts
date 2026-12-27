import { setting } from "./db";

/**
 * BR-41 job types and their BR-42 pricing, from the `job_types` setting. The
 * list belongs to the business (C15-02, A9-05), so nothing else in the code
 * names a type.
 *
 *   handyman  hourly, at the handyman rate (members / non-members)
 *   trade     hourly, at the plumbing-and-electrical rate
 *   quote     always proposed as a quoted price (price on application)
 */
export type Pricing = "handyman" | "trade" | "quote";
export type JobType = { key: string; label: string; pricing: Pricing };

const FALLBACK: JobType[] = [
  { key: "assessment", label: "Assessment", pricing: "handyman" },
];

function isJobType(v: unknown): v is JobType {
  const t = v as JobType;
  return (
    !!t &&
    typeof t.key === "string" &&
    !!t.key &&
    typeof t.label === "string" &&
    !!t.label &&
    (t.pricing === "handyman" || t.pricing === "trade" || t.pricing === "quote")
  );
}

export async function jobTypes(): Promise<JobType[]> {
  const raw = await setting<unknown>("job_types", FALLBACK);
  const list = Array.isArray(raw) ? raw.filter(isJobType) : [];
  return list.length ? list : FALLBACK;
}

export function typeByKey(types: JobType[], key: string): JobType | undefined {
  return types.find((t) => t.key === key);
}

/** "plumbing" from a free label, for keys typed into the settings screen. */
export function slugKey(label: string): string {
  return label
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

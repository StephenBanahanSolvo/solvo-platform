import { redirect } from "next/navigation";
import { currentUser, type User } from "./auth";
import { db } from "./db";

/**
 * Who may do what (B-07, A9-01, BR-39). Every page and route handler asks
 * here; none decides access from `user.role` by itself.
 *
 *   Owner       everything
 *   Office      requests, proposals, assignment, review, calendar and
 *               clients; finances only with `finance_access`
 *   Technician  only their assigned jobs, their own calendar, on-site work;
 *               no client list, no finances, no settings
 *   Client      their own account, properties and jobs
 *
 * `role = 'admin'` is the column that says "staff"; `staff_role` says which
 * kind. A staff row with no staff_role predates 0007 and is treated as an
 * owner, which is what 0007 made every existing admin.
 */

export type StaffRole = "owner" | "office" | "technician";

export function staffRole(u: User | null): StaffRole | null {
  if (!u || u.role !== "admin") return null;
  return u.staff_role ?? "owner";
}

export const isStaff = (u: User | null) => staffRole(u) !== null;
export const isOwner = (u: User | null) => staffRole(u) === "owner";
export const isTechnician = (u: User | null) => staffRole(u) === "technician";

/** Owner or Office: the people who run the admin side. */
export function isOffice(u: User | null): boolean {
  const r = staffRole(u);
  return r === "owner" || r === "office";
}

/** Prices, bills, credit and payment state (A9-01 "finances optional"). */
export function canSeeFinances(u: User | null): boolean {
  const r = staffRole(u);
  return r === "owner" || (r === "office" && !!u?.finance_access);
}

/** Settings, users and roles (A9). */
export const canManageSettings = (u: User | null) => isOwner(u);

/** Page guard: signed in and Owner/Office, or redirected. */
export async function requireOfficePage(): Promise<User> {
  const u = await currentUser();
  if (!u) redirect("/login");
  if (isTechnician(u)) redirect("/work");
  if (!isOffice(u)) redirect("/dashboard?denied=1");
  return u;
}

/** Page guard: any staff member (office or technician). */
export async function requireStaffPage(): Promise<User> {
  const u = await currentUser();
  if (!u) redirect("/login");
  if (!isStaff(u)) redirect("/dashboard?denied=1");
  return u;
}

/** Page guard: Owner only. */
export async function requireOwnerPage(): Promise<User> {
  const u = await requireOfficePage();
  if (!isOwner(u)) redirect("/admin?error=" + encodeURIComponent("That page is for the owner only."));
  return u;
}

/**
 * May this user see this job? Clients: their own. Office: all. Technicians:
 * only jobs they are assigned to.
 */
export async function canSeeJob(u: User | null, jobId: string): Promise<boolean> {
  if (!u) return false;
  if (isOffice(u)) return true;
  const d = await db();
  if (isTechnician(u)) {
    const r = await d
      .prepare("SELECT 1 FROM job_assignees WHERE job_id = ? AND user_id = ?")
      .bind(jobId, u.id)
      .first();
    return !!r;
  }
  const r = await d
    .prepare("SELECT 1 FROM jobs WHERE id = ? AND user_id = ?")
    .bind(jobId, u.id)
    .first();
  return !!r;
}

/**
 * May this user fetch this media item? The owner of the upload, the office,
 * the client whose job or property it belongs to (unless hidden from clients),
 * and a technician assigned to its job or to a job at its property.
 */
export async function canSeeMedia(
  u: User | null,
  m: {
    id?: string;
    owner_user_id: string | null;
    job_id: string | null;
    property_id: string | null;
    client_visible?: number | null;
    kind?: string | null;
  },
): Promise<boolean> {
  if (!u) return false;
  if (m.owner_user_id === u.id) return true;
  if (isOffice(u)) return true;
  const d = await db();
  // C10-06..08, C21: a document version belongs to its document, whose own
  // switch decides; a library file is open to every signed-in account once
  // published. Neither falls through to the property rule below.
  if (m.kind === "document" && m.id) {
    const doc = await d
      .prepare(
        `SELECT doc.user_id, doc.client_visible FROM document_versions v JOIN documents doc ON doc.id = v.document_id
          WHERE v.media_id = ?`,
      )
      .bind(m.id)
      .first<{ user_id: string; client_visible: number }>();
    if (doc) return !isTechnician(u) && doc.user_id === u.id && doc.client_visible === 1;
    const res = await d.prepare("SELECT published FROM resources WHERE media_id = ?").bind(m.id).first<{ published: number }>();
    if (res) return res.published === 1;
  }
  if (isTechnician(u)) {
    // Receipts and other documents are money; technicians see no finances (A9-01).
    if (m.kind === "document") return false;
    const r = await d
      .prepare(
        `SELECT 1 FROM job_assignees a JOIN jobs j ON j.id = a.job_id
          WHERE a.user_id = ?1 AND (j.id = ?2 OR (?3 IS NOT NULL AND j.property_id = ?3))
          LIMIT 1`,
      )
      .bind(u.id, m.job_id, m.property_id)
      .first();
    return !!r;
  }
  if (m.client_visible === 0) return false;
  if (m.job_id) {
    const r = await d
      .prepare("SELECT 1 FROM jobs WHERE id = ? AND user_id = ?")
      .bind(m.job_id, u.id)
      .first();
    if (r) return true;
  }
  if (m.property_id) {
    const r = await d
      .prepare("SELECT 1 FROM properties WHERE id = ? AND user_id = ?")
      .bind(m.property_id, u.id)
      .first();
    if (r) return true;
  }
  return false;
}

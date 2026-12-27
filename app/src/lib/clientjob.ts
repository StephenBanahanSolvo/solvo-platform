import { redirect } from "next/navigation";
import { currentUser, userById, type User } from "./auth";
import { audit } from "./audit";
import { isOffice } from "./authz";
import { db } from "./db";
import type { JobRow } from "./jobview";

/** A page that shows one of the signed-in client's own jobs; anything else is not found. */
export async function requireOwnJob(id: string): Promise<{ user: User; job: JobRow }> {
  const user = await currentUser();
  if (!user) redirect("/login");
  const d = await db();
  const job = await d
    .prepare("SELECT * FROM jobs WHERE id = ? AND user_id = ?")
    .bind(id, user.id)
    .first<JobRow>();
  if (!job) redirect("/jobs?missing=1");
  return { user, job };
}

export function stepName(step: number): string {
  return step === 1 ? "Basics" : step === 2 ? "Details" : "Schedule";
}

/**
 * A4-15: the client's job page, or the office seeing it as that client sees
 * it (`?preview=1`). In a preview the page is the client's, read-only: the
 * viewer is the office, every action is disabled, and the view is audited.
 */
export async function jobForPage(id: string, preview: boolean): Promise<{ user: User; job: JobRow; preview: boolean }> {
  if (!preview) return { ...(await requireOwnJob(id)), preview: false };
  const viewer = await currentUser();
  if (!viewer) redirect("/login");
  if (!isOffice(viewer)) return { ...(await requireOwnJob(id)), preview: false };
  const d = await db();
  const job = await d.prepare("SELECT * FROM jobs WHERE id = ?").bind(id).first<JobRow>();
  if (!job) redirect("/admin/jobs");
  const owner = await userById(job.user_id);
  if (!owner) redirect("/admin/jobs");
  await audit(viewer, "user", owner.id, "see_as_client", { job: job.name });
  return { user: owner, job, preview: true };
}

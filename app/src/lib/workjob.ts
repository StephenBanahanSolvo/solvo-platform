import { currentUser, type User } from "./auth";
import { actorFor, type Actor } from "./jobs";
import { db } from "./db";
import type { JobRow } from "./jobview";

/** A staff member acting on a job they may work on (office: any; technician: assigned). */
export async function staffJob(id: string): Promise<{ user: User; job: JobRow; actor: Actor } | null> {
  const user = await currentUser();
  if (!user || user.role !== "admin") return null;
  const d = await db();
  const job = await d.prepare("SELECT * FROM jobs WHERE id = ?").bind(id).first<JobRow>();
  if (!job) return null;
  const actor = await actorFor(user, job);
  if (actor !== "office" && actor !== "technician") return null;
  return { user, job, actor };
}

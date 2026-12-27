import type { User } from "./auth";
import { auditStmt } from "./audit";
import { isOffice, isTechnician } from "./authz";
import { db, now, ulid } from "./db";

/**
 * The job state machine. Every status change in the app goes through
 * `transition()`; no route writes `jobs.status` itself.
 *
 * Statuses and who moves them are Steve's table in spec v0.7 Section 2
 * ("Job data model, statuses and naming"), plus the Section 3 lifecycle:
 * jobs the office creates start at Proposed (BR-38), emergencies skip
 * acceptance and go straight to Confirmed (BR-34).
 */

export const STATUSES = [
  "Draft",
  "Requested",
  "Proposed",
  "Confirmed",
  "In progress",
  "Under review",
  "Completed",
  "Paid",
  "Cancelled",
] as const;
export type Status = (typeof STATUSES)[number];

export type Actor = "client" | "office" | "technician" | "system";

type Edge = { from: Status; to: Status; by: Actor[]; note?: string };

/**
 * Until stage 3 ships proposals, the office could not move a request at all
 * under v0.7's rules, which would strand every request made on the live site.
 * This one legacy edge (office: Requested → Confirmed, the phase-1 "confirm
 * and send invitation") keeps it working, and stage 3 removes it.
 */
export const LEGACY_DIRECT_CONFIRM = false;

const EDGES: Edge[] = [
  { from: "Draft", to: "Requested", by: ["client"], note: "C17-06 submit for review" },
  { from: "Draft", to: "Proposed", by: ["office"], note: "BR-38 office-created job" },
  { from: "Draft", to: "Confirmed", by: ["office"], note: "BR-34 emergency" },
  { from: "Requested", to: "Proposed", by: ["office"], note: "A2-04 send proposal" },
  { from: "Requested", to: "Confirmed", by: ["office"], note: "BR-34 emergency" },
  { from: "Requested", to: "Cancelled", by: ["client", "office"] },
  { from: "Proposed", to: "Proposed", by: ["office"], note: "revised proposal" },
  { from: "Proposed", to: "Confirmed", by: ["client"], note: "C14-02 accept" },
  { from: "Proposed", to: "Cancelled", by: ["client", "office", "system"], note: "C14-02 decline / BR-33 deadline / cancel (J-07)" },
  { from: "Confirmed", to: "Proposed", by: ["office"], note: "A2-08 reschedule sends a new proposal" },
  { from: "Confirmed", to: "In progress", by: ["technician", "office"], note: "A6-01 start" },
  { from: "Confirmed", to: "Cancelled", by: ["client", "office"] },
  { from: "In progress", to: "Under review", by: ["technician", "office"], note: "A6-09 complete" },
  { from: "Under review", to: "In progress", by: ["office"], note: "sent back to the technician" },
  { from: "Under review", to: "Completed", by: ["office"], note: "BR-44 office releases" },
  { from: "Completed", to: "Paid", by: ["office", "system"], note: "A6-10 mark paid; C14-10 Pay now" },
];

export function canMove(from: Status, to: Status, by: Actor, opts: { emergency?: boolean; agreedForClient?: boolean } = {}): boolean {
  // A4-18, BR-59: the office records an office-run client's agreement to an estimate.
  if (from === "Proposed" && to === "Confirmed" && by === "office") return !!opts.agreedForClient;
  if (from === "Requested" && to === "Confirmed" && by === "office") {
    return !!opts.emergency || LEGACY_DIRECT_CONFIRM;
  }
  if (from === "Draft" && to === "Confirmed") return by === "office" && !!opts.emergency;
  return EDGES.some((e) => e.from === from && e.to === to && e.by.includes(by));
}

/** Which kind of actor `u` is with respect to this job. */
export async function actorFor(u: User, job: { id: string; user_id: string }): Promise<Actor | null> {
  if (isOffice(u)) return "office";
  if (isTechnician(u)) {
    const d = await db();
    const r = await d
      .prepare("SELECT 1 FROM job_assignees WHERE job_id = ? AND user_id = ?")
      .bind(job.id, u.id)
      .first();
    return r ? "technician" : null;
  }
  return job.user_id === u.id ? "client" : null;
}

/** Statuses that hold time in the calendar and so block availability. */
export const HOLDS_TIME: Status[] = ["Proposed", "Confirmed", "In progress"];
/** Statuses that are over, one way or another. */
export const CLOSED: Status[] = ["Completed", "Paid", "Cancelled"];

/**
 * J-07: Declined is no longer a status. Every Cancelled job records one of
 * these reasons (stored as the text, in jobs.cancel_reason) and who started
 * it (jobs.cancel_initiator: client, office or system). Only a late
 * cancellation of a Confirmed job or no access on arrival can carry a charge.
 */
export const CANCEL_REASONS = {
  declined: "Proposal declined",
  expired: "Proposal expired",
  beforeWork: "Cancelled before work started",
  noAccess: "No access on arrival",
  extension: "Moved by an extension",
} as const;
export type CancelInitiator = "client" | "office" | "system";

/** The columns a cancellation sets, for transition()'s `set`. */
export function cancelSet(reason: string, initiator: CancelInitiator, userId: string | null) {
  return { cancelled_at: now(), cancelled_by: userId, cancel_reason: reason, cancel_initiator: initiator };
}

/** Where a client sees this job: C8 upcoming (until Paid) or C9 history (C8-01, C9-01). */
export function isUpcoming(s: string): boolean {
  return ["Requested", "Proposed", "Confirmed", "In progress", "Under review", "Completed"].includes(s);
}

export class TransitionError extends Error {}

/**
 * Move a job from one status to another, with the column changes that go
 * with it. The UPDATE is conditional on the current status, so two people
 * acting at once cannot both succeed: the second gets a TransitionError,
 * not a silently overwritten job.
 */
export async function transition(opts: {
  jobId: string;
  from: Status;
  to: Status;
  by: Actor;
  user: User | null;
  set?: Record<string, string | number | null>;
  note?: string;
  emergency?: boolean;
  /** A4-18: only for an office-run account, checked by the caller. */
  agreedForClient?: boolean;
}): Promise<void> {
  const { jobId, from, to, by, user, set = {}, note, emergency, agreedForClient } = opts;
  if (!canMove(from, to, by, { emergency, agreedForClient })) {
    throw new TransitionError(`A job cannot go from ${from} to ${to} that way.`);
  }
  const cols = Object.keys(set);
  for (const c of cols) {
    if (!/^[a-z_]+$/.test(c)) throw new TransitionError(`bad column ${c}`);
  }
  const t = now();
  const d = await db();
  const assignments = ["status = ?", "updated_at = ?", ...cols.map((c) => `${c} = ?`)];
  const res = await d
    .prepare(`UPDATE jobs SET ${assignments.join(", ")} WHERE id = ? AND status = ?`)
    .bind(to, t, ...cols.map((c) => set[c]), jobId, from)
    .run();
  if (!res.meta.changes) {
    throw new TransitionError("This job has just been changed by someone else. Please reload and try again.");
  }
  await d.batch([
    d
      .prepare(
        "INSERT INTO job_events (id, job_id, from_status, to_status, by_user_id, note) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .bind(ulid(), jobId, from, to, user?.id ?? null, note ?? null),
    await auditStmt(user, "job", jobId, `status:${from}->${to}`, { by, ...set, note }),
  ]);
  // BR-58: the job's other visits follow its status.
  const { visitsFollowStatus } = await import("./visits");
  await visitsFollowStatus(jobId, from, to);
}

/**
 * J-03/J-04: allocate the next job number for a client. The counter on the
 * user row only ever goes up, so a deleted draft's number is never reused.
 */
export async function nextJobSeq(userId: string): Promise<number> {
  const d = await db();
  const row = await d
    .prepare(
      "UPDATE users SET next_job_seq = next_job_seq + 1, updated_at = unixepoch() WHERE id = ? RETURNING next_job_seq - 1 AS seq",
    )
    .bind(userId)
    .first<{ seq: number }>();
  if (!row) throw new Error("unknown client");
  return row.seq;
}

/** "MUR01-003 Plumbing", or "MUR01-003" before a type is chosen (J-03). */
export function jobName(clientCode: string | null, seq: number, typeLabel?: string | null): string {
  const base = `${clientCode ?? "SOL00"}-${String(seq).padStart(3, "0")}`;
  return typeLabel ? `${base} ${typeLabel}` : base;
}

/**
 * BR-31/BR-32 (spec v0.31) response deadline for a proposal sent at `sentAt`
 * for a start at `start`: `cutoffHours` (24) before the start; for a visit
 * sooner than that, the start itself, which the office can change (A2-03).
 */
export function responseDeadline(
  sentAt: number,
  start: number,
  s: { cutoffHours: number },
): number {
  // BR-31 (v0.31): a set time before the visit (24 hours). BR-32: for a visit sooner than that,
  // the deadline defaults to the start itself and the office can change it (A2-03).
  const cutoff = start - s.cutoffHours * 3600;
  return sentAt < cutoff ? cutoff : start;
}

import { db } from "./db";
import { jobTypes } from "./jobtypes";
import { lineAmount } from "./rates";

/**
 * One loader for one job record (J-01: C14, A2 and A6 are windows onto the
 * same record). `forClient` is the only switch between what the client sees
 * and what staff see: it drops internal notes and staff media hidden from the
 * client (A2-10, BR-37). Pages never filter for themselves.
 */

export type JobRow = {
  id: string;
  user_id: string;
  property_id: string | null;
  job_seq: number;
  name: string;
  type: string | null;
  status: string;
  draft_step: number;
  is_emergency: number;
  created_by: string | null;
  client_note: string | null;
  access_override: string | null;
  client_home: number | null;
  use_credit: number;
  client_estimate_min: number | null;
  requested_start: number | null;
  proposed_start: number | null;
  duration_min: number | null;
  proposal_note: string | null;
  proposed_at: number | null;
  response_deadline: number | null;
  changes_requested_at: number | null;
  confirmed_start: number | null;
  confirmed_at: number | null;
  admin_note: string | null;
  declined_at: number | null;
  cancelled_at: number | null;
  cancel_reason: string | null;
  cancel_initiator: "client" | "office" | "system" | null;
  started_at: number | null;
  timer_started_at: number | null;
  timer_seconds: number;
  finished_at: number | null;
  report_text: string | null;
  /** A6-22: on-site drafts, saved before completing. */
  report_draft: string | null;
  office_note_draft: string | null;
  draft_saved_at: number | null;
  released_at: number | null;
  paid_at: number | null;
  paid_method: string | null;
  receipt_media_id: string | null;
  credit_applied_eur: number;
  /** A2-29: paid before the work; the bill is settled against it. */
  prepaid_eur: number | null;
  prepaid_method: string | null;
  prepaid_at: number | null;
  /** A2-15: set when the request came from a service (C22). */
  service_id: string | null;
  /** A2-17: estimated materials on the proposal, shown to the client; null when not included. */
  materials_estimate_eur: number | null;
  /** C14-13, BR-47: the start before another job's extension moved it; null once answered. */
  moved_from_start: number | null;
  /** A2-23, C14-20: a set of more visits waiting for the client's answer. */
  visits_proposed_at: number | null;
  visits_deadline: number | null;
  visits_note: string | null;
  visits_changes_note: string | null;
  visits_changes_at: number | null;
  moved_at: number | null;
  created_at: number;
  updated_at: number;
};

export type Line = {
  id: string;
  sort_order: number;
  type_key: string;
  type_label: string;
  description: string | null;
  mode: "hours" | "quote";
  hours: number | null;
  actual_hours: number | null;
  rate_eur: number | null;
  quote_eur: number | null;
};

export type JobMessage = {
  id: string;
  author_name: string;
  kind: string;
  visibility: string;
  body: string;
  created_at: number;
};

export type JobMedia = {
  id: string;
  kind: string;
  mime: string;
  caption: string | null;
  tag: string | null;
  client_visible: number;
  owner_user_id: string | null;
  important: number;
  task_id: string | null;
  created_at: number;
};

export type JobTask = {
  id: string;
  name: string;
  description: string | null;
  status: "open" | "done" | "not_done";
  reason: string | null;
  done_at: number | null;
  sort_order: number;
};

export type JobFull = {
  job: JobRow;
  client: { id: string; name: string | null; email: string; phone: string | null; client_code: string | null; is_member: number; nif: string | null; is_company: number; contact_name: string | null };
  property: { id: string; label: string; address_text: string | null; access_notes: string | null } | null;
  types: { key: string; label: string }[];
  lines: Line[];
  /** A2-23: extra work proposed with more visits, not yet approved; never billed. */
  pendingLines: Line[];
  assignees: { id: string; name: string | null; email: string }[];
  messages: JobMessage[];
  media: JobMedia[];
  tasks: JobTask[];
  estimate: number;
};

export async function loadJob(id: string, opts: { forClient: boolean }): Promise<JobFull | null> {
  const d = await db();
  const job = await d.prepare("SELECT * FROM jobs WHERE id = ?").bind(id).first<JobRow>();
  if (!job) return null;

  const [client, property, typesRes, linesRes, assRes, msgRes, mediaRes, taskRes] = await Promise.all([
    d
      .prepare("SELECT id, name, email, phone, client_code, is_member, nif, is_company, contact_name FROM users WHERE id = ?")
      .bind(job.user_id)
      .first<JobFull["client"]>(),
    job.property_id
      ? d
          .prepare("SELECT id, label, address_text, access_notes FROM properties WHERE id = ?")
          .bind(job.property_id)
          .first<NonNullable<JobFull["property"]>>()
      : Promise.resolve(null),
    d
      .prepare("SELECT type_key AS key, type_key AS label FROM job_types_chosen WHERE job_id = ? ORDER BY sort_order")
      .bind(id)
      .all<{ key: string; label: string }>(),
    d.prepare("SELECT * FROM job_lines WHERE job_id = ? ORDER BY sort_order").bind(id).all<Line>(),
    d
      .prepare(
        "SELECT u.id, u.name, u.email FROM job_assignees a JOIN users u ON u.id = a.user_id WHERE a.job_id = ? ORDER BY u.name",
      )
      .bind(id)
      .all<{ id: string; name: string | null; email: string }>(),
    d
      .prepare(
        `SELECT id, author_name, kind, visibility, body, created_at FROM job_messages
          WHERE job_id = ? ${opts.forClient ? "AND visibility = 'client'" : ""} ORDER BY created_at`,
      )
      .bind(id)
      .all<JobMessage>(),
    d
      .prepare(
        `SELECT id, kind, mime, caption, tag, client_visible, owner_user_id, important, task_id, created_at FROM media
          WHERE job_id = ? AND upload_state = 'complete' AND kind != 'document'
            ${opts.forClient ? "AND client_visible = 1" : ""}
            AND id IS NOT ? ORDER BY created_at`,
      )
      .bind(id, job.receipt_media_id)
      .all<JobMedia>(),
    d
      .prepare("SELECT id, name, description, status, reason, done_at, sort_order FROM job_tasks WHERE job_id = ? ORDER BY sort_order, created_at")
      .bind(id)
      .all<JobTask>(),
  ]);
  if (!client) return null;

  const all = linesRes.results ?? [];
  const lines = all.filter((l) => !(l as Line & { pending?: number }).pending);
  const pendingLines = all.filter((l) => !!(l as Line & { pending?: number }).pending);
  const catalogue = await jobTypes();
  return {
    job,
    client,
    property: property ?? null,
    // Labels come from the catalogue; a type since removed keeps its key.
    types: (typesRes.results ?? []).map((t) => ({
      key: t.key,
      label: catalogue.find((c) => c.key === t.key)?.label ?? t.key,
    })),
    lines,
    pendingLines,
    assignees: assRes.results ?? [],
    messages: msgRes.results ?? [],
    media: mediaRes.results ?? [],
    tasks: taskRes.results ?? [],
    estimate: lines.reduce((sum, l) => sum + lineAmount(l), 0),
  };
}

/** The start that matters right now: confirmed, else proposed, else preferred. */
export function effectiveStart(j: Pick<JobRow, "confirmed_start" | "proposed_start" | "requested_start">): number | null {
  return j.confirmed_start ?? j.proposed_start ?? j.requested_start;
}

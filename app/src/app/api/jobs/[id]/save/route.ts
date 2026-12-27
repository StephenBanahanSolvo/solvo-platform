import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { slotIsFree, formatDateLong } from "@/lib/availability";
import { db, env, now, ulid } from "@/lib/db";
import { sendPlain } from "@/lib/email";
import { redirectTo, str } from "@/lib/http";
import { jobName, transition, TransitionError } from "@/lib/jobs";
import { jobTypes } from "@/lib/jobtypes";
import type { JobRow } from "@/lib/jobview";
import { notify } from "@/lib/notify";
import { getService } from "@/lib/services";

export const dynamic = "force-dynamic";

type Action = "autosave" | "next" | "back" | "exit" | "submit";

/**
 * Saves one step of a draft (C15, C16, C17) and moves between steps.
 *
 * Every action saves first, so "Back", "Save and exit" and the background
 * autosave can never lose what was typed (C15-05, C16-05, C5-01's "go back a
 * step without losing what they entered"). Validation only blocks moving
 * forward: you may save a half-finished step, not submit one.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auto = req.headers.get("x-autosave") === "1";
  const user = await currentUser();
  if (!user) return auto ? new Response(null, { status: 401 }) : redirectTo("/login");
  const { id } = await params;

  const d = await db();
  const job = await d
    .prepare("SELECT * FROM jobs WHERE id = ? AND user_id = ?")
    .bind(id, user.id)
    .first<JobRow>();
  if (!job) return auto ? new Response(null, { status: 404 }) : redirectTo("/jobs");
  if (job.status !== "Draft")
    return auto ? new Response(null, { status: 409 }) : redirectTo(`/jobs/${id}`);

  const form = await req.formData();
  const step = Math.min(3, Math.max(1, Number(str(form.get("step"))) || 1));
  const action = (str(form.get("action")) || "exit") as Action;
  const page = (s: number, q = "") => `/jobs/${id}/edit?step=${s}${q}`;
  const fail = (s: number, msg: string) =>
    auto ? new Response(null, { status: 204 }) : redirectTo(page(s, "&error=" + encodeURIComponent(msg)));

  const t = now();
  const stmts: D1PreparedStatement[] = [];
  // C22-06/07: a request from a service has the service as its kind of work,
  // and may need the client's files before it goes further.
  const service = job.service_id ? await getService(job.service_id) : null;
  const filesMissing = async () => {
    if (!service?.upload_prompt || !service.upload_required) return false;
    const n = await d.prepare("SELECT COUNT(*) AS n FROM documents WHERE job_id = ? AND user_id = ?").bind(id, user.id).first<{ n: number }>();
    return !n?.n;
  };

  // ---------- step 1: types and property (C15)
  if (step === 1) {
    const catalogue = await jobTypes();
    const picked = form
      .getAll("types")
      .map((v) => (typeof v === "string" ? v : ""))
      .filter((k) => catalogue.some((c) => c.key === k));
    const unique = [...new Set(picked)];

    let propertyId = str(form.get("property_id"));
    const newLabel = str(form.get("new_label")).slice(0, 60);
    const newAddress = str(form.get("new_address")).slice(0, 500);
    if (auto && propertyId === "new") {
      // Never create a property from a background save: it fires every few
      // seconds while the address is being typed. Keep what the job had.
      propertyId = job.property_id ?? "";
    } else if (propertyId === "new" || (!propertyId && newAddress)) {
      if (!newAddress && !auto) return fail(1, "Give the new property's address, or pick one you already have.");
      if (newAddress) {
        // C15-04 "+ Add a property". The service-area check (C5-04) arrives
        // with sign-up v2; until then the office sees the address on the request.
        propertyId = ulid();
        stmts.push(
          d
            .prepare("INSERT INTO properties (id, user_id, label, address_text, access_notes) VALUES (?, ?, ?, ?, ?)")
            .bind(propertyId, user.id, newLabel || "Another property", newAddress, str(form.get("new_access")) || null),
        );
      } else propertyId = "";
    } else if (propertyId) {
      const own = await d
        .prepare("SELECT id FROM properties WHERE id = ? AND user_id = ?")
        .bind(propertyId, user.id)
        .first();
      if (!own) propertyId = "";
    }

    if (service) {
      // C22-06: no type list; the name keeps the service's title.
      stmts.push(d.prepare("UPDATE jobs SET property_id = ?, updated_at = ? WHERE id = ?").bind(propertyId || null, t, id));
    } else {
      stmts.push(d.prepare("DELETE FROM job_types_chosen WHERE job_id = ?").bind(id));
      unique.forEach((k, i) =>
        stmts.push(
          d.prepare("INSERT INTO job_types_chosen (job_id, type_key, sort_order) VALUES (?, ?, ?)").bind(id, k, i),
        ),
      );
      // J-06: the name uses the first type chosen.
      const firstLabel = unique.length ? catalogue.find((c) => c.key === unique[0])!.label : null;
      stmts.push(
        d
          .prepare("UPDATE jobs SET type = ?, name = ?, property_id = ?, updated_at = ? WHERE id = ?")
          .bind(firstLabel, jobName(user.client_code, job.job_seq, firstLabel), propertyId || null, t, id),
      );
    }

    if (action === "next") {
      if (!unique.length && !service) {
        await d.batch(stmts);
        return fail(1, "Pick at least one type of job.");
      }
      if (!propertyId) {
        await d.batch(stmts);
        return fail(1, "Choose which property this job is for.");
      }
    }
  }

  // ---------- step 2: description (C16; media upload separately)
  if (step === 2) {
    stmts.push(
      d
        .prepare("UPDATE jobs SET client_note = ?, updated_at = ? WHERE id = ?")
        .bind(str(form.get("client_note")).slice(0, 5000) || null, t, id),
    );
    if (action === "next" && (await filesMissing())) {
      await d.batch(stmts);
      return fail(2, "Add at least one file before you continue.");
    }
  }

  // ---------- step 3: schedule and access (C17)
  let start = 0;
  if (step === 3) {
    start = Number(str(form.get("start"))) || 0;
    stmts.push(
      d
        .prepare(
          `UPDATE jobs SET requested_start = ?, client_estimate_min = ?, access_override = ?, client_home = ?, use_credit = ?, updated_at = ?
            WHERE id = ?`,
        )
        .bind(
          start || null,
          // C17-03: the client's guide length; a guide only, never a limit.
          [60, 120, 180, 240, 480].includes(Number(str(form.get("estimate")))) ? Number(str(form.get("estimate"))) : null,
          str(form.get("access")).slice(0, 2000) || null,
          str(form.get("home")) === "1" ? 1 : 0,
          user.is_member && str(form.get("use_credit")) === "1" ? 1 : 0,
          t,
          id,
        ),
    );
  }

  // C18-02: remember the step to resume at.
  const nextStep =
    action === "next" ? Math.min(3, step + 1) : action === "back" ? Math.max(1, step - 1) : step;
  stmts.push(d.prepare("UPDATE jobs SET draft_step = ? WHERE id = ?").bind(nextStep, id));
  await d.batch(stmts);

  if (auto) return new Response(null, { status: 204 });
  if (action === "exit") return redirectTo("/jobs/drafts?saved=" + encodeURIComponent(job.name));
  if (action !== "submit") return redirectTo(page(nextStep));

  // ---------- submit for review (C17-06)
  const fresh = await d.prepare("SELECT * FROM jobs WHERE id = ?").bind(id).first<JobRow>();
  const chosen = await d.prepare("SELECT COUNT(*) AS n FROM job_types_chosen WHERE job_id = ?").bind(id).first<{ n: number }>();
  if (!fresh || (!chosen?.n && !service)) return fail(1, "Pick at least one type of job before submitting.");
  if (await filesMissing()) return fail(2, "Add at least one file before submitting.");
  if (!fresh.property_id) return fail(1, "Choose which property this job is for before submitting.");
  if (!start) return fail(3, "Choose a preferred day and start time.");
  if (!(await slotIsFree(start))) return fail(3, "That time has just been taken. Please choose another.");

  try {
    await transition({ jobId: id, from: "Draft", to: "Requested", by: "client", user, note: "Submitted for review" });
  } catch (err) {
    if (err instanceof TransitionError) return fail(3, err.message);
    throw err;
  }

  const e = await env();
  const when = formatDateLong(start);
  const { results: taskRows } = await d.prepare("SELECT name FROM job_tasks WHERE job_id = ? ORDER BY sort_order, created_at").bind(id).all<{ name: string }>();
  const taskText = taskRows?.length ? `\nTasks (C16-07):\n${taskRows.map((t, i) => `  ${i + 1}. ${t.name}`).join("\n")}\n` : "";
  await notify(
    { kind: "office" },
    {
      kind: "request",
      title: `New request — ${fresh.name}`,
      body: `${user.name ?? user.email} has asked for ${fresh.name}.\n\nPreferred start: ${when}\n${fresh.client_note ? `\n${fresh.client_note}\n` : ""}${taskText}\nReview it and send a proposal.`,
      link: `/admin/jobs/${id}`,
      jobId: id,
    },
  );
  await sendPlain({
    to: user.email,
    subject: `We have your request — ${fresh.name}`,
    template: "job-requested-client",
    relatedId: id,
    text: `Hello${user.name ? " " + user.name.split(" ")[0] : ""},

We have your request:

  Reference: ${fresh.name}
  Preferred: ${when}

Nothing is booked yet. Solvo will review it and send you a proposal with a time, how long it should take and an estimate or quote. Accepting the proposal books it in.

${e.SITE_URL}/jobs/${id}

Solvo Home Services
Home maintenance, engineered.`,
  });

  return redirectTo(`/jobs/${id}/submitted`);
}

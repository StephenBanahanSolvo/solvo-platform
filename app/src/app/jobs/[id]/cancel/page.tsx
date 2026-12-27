import Link from "next/link";
import { redirect } from "next/navigation";
import { previewCancel, CHARGE_WORDS } from "@/lib/charges";
import { requireOwnJob } from "@/lib/clientjob";
import { formatDateLong } from "@/lib/availability";
import { loadJob, effectiveStart } from "@/lib/jobview";
import { eurExact } from "@/lib/rates";

export const dynamic = "force-dynamic";
export const metadata = { title: "Cancel job" };

/** C14-05: before cancelling, say exactly what it will cost (BR-25..BR-30). */
export default async function CancelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { job } = await requireOwnJob(id);
  if (!["Requested", "Proposed", "Confirmed"].includes(job.status)) redirect(`/jobs/${id}`);
  const full = (await loadJob(id, { forClient: true }))!;
  const start = effectiveStart(job);
  // C14-13, BR-47: moved by an extension, so always free.
  const moved = job.status === "Confirmed" && !!job.moved_at;
  const p = moved ? null : await previewCancel({ start, is_emergency: job.is_emergency, status: job.status, user_id: job.user_id }, full.estimate);

  return (
    <div className="stack narrow">
      <h1>Cancel {job.name}?</h1>
      <div className="card">
        {start && job.status === "Confirmed" && <p>It is booked for {formatDateLong(start)}.</p>}
        {!p ? (
          <p>There is no charge for cancelling now. The time will be freed for someone else.</p>
        ) : p.free ? (
          <p>
            This is less than a day before the start, so a {CHARGE_WORDS[p.kind].toLowerCase()} charge of{" "}
            <strong>{eurExact(p.amount)}</strong> would normally apply. You have not used this year&apos;s free late cancellation,
            so <strong>there is nothing to pay</strong> — but it uses up that free one.
          </p>
        ) : (
          <p>
            {p.kind === "emergency_callout"
              ? "Solvo is already on the way to an emergency, so the emergency call-out "
              : "This is less than a day before the start, so a late-cancellation charge "}
            of <strong>{eurExact(p.amount)}</strong> applies.
            {p.kind !== "emergency_callout" && " Solvo Plus members pay it from credit first."}
          </p>
        )}
        <div className="btn-row">
          <form method="post" action="/api/jobs/cancel">
            <input type="hidden" name="job_id" value={id} />
            <button className="btn btn-danger" type="submit">
              {p && !p.free ? `Cancel and accept the ${eurExact(p.amount)} charge` : "Cancel the job"}
            </button>
          </form>
          <Link className="btn btn-secondary" href={`/jobs/${id}`}>Keep it</Link>
        </div>
      </div>
    </div>
  );
}

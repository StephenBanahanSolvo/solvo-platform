import Link from "next/link";
import { redirect } from "next/navigation";
import { requireOwnJob } from "@/lib/clientjob";

export const dynamic = "force-dynamic";
export const metadata = { title: "Delete draft" };

/** C18-03: delete asks for confirmation first. */
export default async function DeleteDraftPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { job } = await requireOwnJob(id);
  if (job.status !== "Draft") redirect(`/jobs/${id}`);
  return (
    <div className="stack narrow">
      <h1>Delete {job.name}?</h1>
      <div className="card">
        <p>
          This deletes the draft and any photos, videos or voice notes you added to it. It cannot be undone. The
          job number {job.name.split(" ")[0]} will not be used again.
        </p>
        <div className="btn-row">
          <form method="post" action={`/api/jobs/${id}/delete`}>
            <button className="btn btn-danger" type="submit">Delete this draft</button>
          </form>
          <Link className="btn btn-secondary" href={`/jobs/${id}/edit?step=${job.draft_step}`}>Keep it</Link>
        </div>
      </div>
    </div>
  );
}

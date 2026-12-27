import Link from "next/link";
import JobName from "@/components/JobName";
import { requireOwnJob } from "@/lib/clientjob";

export const dynamic = "force-dynamic";
export const metadata = { title: "Request sent" };

/** C19: confirmation and what happens next. */
export default async function SubmittedPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { job } = await requireOwnJob(id);
  return (
    <div className="stack narrow">
      <div className="msg msg-ok" role="status">Your request has been sent.</div>
      <h1><JobName name={job.name} /></h1>
      <div className="card">
        <h2>What happens next</h2>
        <ol>
          <li>Solvo reviews your request, and may ask a question first.</li>
          <li>You get a proposal: a date and time, how long it should take, and an estimate or quote.</li>
          <li>Accepting the proposal books it in and adds it to your calendar.</li>
        </ol>
        <p className="muted">We will email you at each step, and it shows on your dashboard.</p>
        <div className="btn-row">
          <Link className="btn btn-primary" href="/dashboard">Go to dashboard</Link>
          <Link className="btn btn-secondary" href={`/jobs/${id}`}>View this job</Link>
        </div>
      </div>
    </div>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "Schedule work" };

/** C11: start a new job, or continue a draft. Bigger projects start here too (C11-03). */
export default async function NewWorkPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const d = await db();
  const drafts = await d
    .prepare("SELECT COUNT(*) AS n FROM jobs WHERE user_id = ? AND status = 'Draft'")
    .bind(user.id)
    .first<{ n: number }>();

  return (
    <div className="stack narrow">
      <h1>Schedule work</h1>
      <div className="card">
        <h2>Something new</h2>
        <p className="muted">
          Three short steps: what kind of work, the details (photos, video or a voice note help), and when suits
          you. Solvo then sends you a proposal with a time and an estimate or quote. Bigger projects start here
          too — we will quote rather than estimate hours.
        </p>
        <form method="post" action="/api/jobs/draft">
          <button className="btn btn-primary" type="submit">
            Schedule work
          </button>
        </form>
      </div>
      {(drafts?.n ?? 0) > 0 && (
        <div className="card">
          <h2>Continue a draft</h2>
          <p className="muted">
            You have {drafts!.n} unfinished {drafts!.n === 1 ? "job" : "jobs"}.
          </p>
          <Link className="btn btn-secondary" href="/jobs/drafts">
            Continue a draft ({drafts!.n})
          </Link>
        </div>
      )}
    </div>
  );
}

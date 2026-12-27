import Link from "next/link";

/**
 * C3-03, C8-04, C11-01: "Schedule work" is the one name for asking for work.
 * With no drafts waiting it starts a new job straight away (a POST, so the
 * draft and its name are made at once); otherwise it opens C11, which offers
 * the drafts first.
 */
export default function ScheduleWork({ drafts, large = false }: { drafts: number; large?: boolean }) {
  const cls = `btn btn-primary${large ? " btn-lg" : ""}`;
  if (drafts > 0) {
    return (
      <Link className={cls} href="/jobs/new">
        Schedule work
      </Link>
    );
  }
  return (
    <form method="post" action="/api/jobs/draft" className="inline-form">
      <button className={cls} type="submit">
        Schedule work
      </button>
    </form>
  );
}

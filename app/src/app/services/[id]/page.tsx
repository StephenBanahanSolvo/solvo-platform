import Link from "next/link";
import { notFound } from "next/navigation";
import ServiceBuy from "@/components/ServiceBuy";
import { currentUser } from "@/lib/auth";
import { renderMarkdown } from "@/lib/markdown";
import { rates, vatNote } from "@/lib/rates";
import { getService } from "@/lib/services";

export const dynamic = "force-dynamic";

/**
 * C22-04: a service's full write-up, when the office has given it one
 * (A13-02). Public, like the catalogue. The markdown is escaped before it is
 * parsed (src/lib/markdown.ts), so no HTML typed into it reaches the page.
 */
export default async function ServiceDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [s, user, r] = await Promise.all([getService(id), currentUser(), rates()]);
  if (!s || !s.active || !s.details) notFound();
  return (
    <div className="stack">
      <Link className="backlink" href="/services">
        <span aria-hidden="true">&larr;</span> Back to all services
      </Link>
      <h1>{s.title}</h1>
      {s.description && <p className="lead">{s.description}</p>}
      <article className="card prose service-details" dangerouslySetInnerHTML={{ __html: renderMarkdown(s.details) }} />
      <section className="card stack">
        <h2>Request it</h2>
        <p className="muted">
          Requesting starts a normal job: Solvo replies with a proposal and a time for you to accept. {vatNote(r)}
        </p>
        <ServiceBuy s={s} r={r} user={user} />
      </section>
    </div>
  );
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await getService(id);
  return { title: s?.title ?? "Service" };
}

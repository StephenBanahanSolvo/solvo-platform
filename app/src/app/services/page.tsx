import Link from "next/link";
import { currentUser } from "@/lib/auth";
import ServiceBuy from "@/components/ServiceBuy";
import { rates, vatNote } from "@/lib/rates";
import { listServices } from "@/lib/services";

export const dynamic = "force-dynamic";
export const metadata = { title: "Services" };

/**
 * C22: fixed-scope services anyone with an account can request. Each shows
 * its price and the member price (BR-51); requesting one starts a normal job
 * request with the service named (C22-02, A2-15).
 */
export default async function ServicesPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const [user, list, r] = await Promise.all([currentUser(), listServices({ activeOnly: true }), rates()]);

  return (
    <div className="stack">
      <h1>Services</h1>
      <p className="muted">
        One-off jobs with a set scope. Anyone with an account can book, and Solvo Plus members get {r.serviceMemberDiscountPct}% off the prices. {vatNote(r)}
      </p>
      {error && <div className="msg msg-error" role="alert">{error}</div>}
      {!list.length ? (
        <div className="card empty"><p>No services listed yet.</p></div>
      ) : (
        <div className="grid">
          {list.map((s) => (
            <section key={s.id} className="card stack">
              <h2>{s.title}</h2>
              {s.description && <p style={{ whiteSpace: "pre-wrap" }}>{s.description}</p>}
              {s.included && (
                <>
                  <h3>What is included</h3>
                  <ul>
                    {s.included.split("\n").map((l) => l.trim()).filter(Boolean).map((l, i) => <li key={i}>{l.replace(/^[-•]\s*/, "")}</li>)}
                  </ul>
                </>
              )}
              {s.details && (
                <p>
                  <Link href={`/services/${s.id}`}>More details and full prices</Link>
                </p>
              )}
              <ServiceBuy s={s} r={r} user={user} />
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

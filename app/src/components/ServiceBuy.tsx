import Link from "next/link";
import type { User } from "@/lib/auth";
import { isStaff } from "@/lib/authz";
import { eurExact, servicePrice, type Rates } from "@/lib/rates";
import type { Service } from "@/lib/services";

/**
 * C22-01/02: a service's price, member price (BR-51), site-visit note and
 * "Request this service" (or, for staff, a note in its place: C22-05), shared by the catalogue and the details page.
 */
export default function ServiceBuy({ s, r, user }: { s: Service; r: Rates; user: User | null }) {
  return (
    <>
      {s.price_eur !== null ? (
        <p>
          <strong>
            {s.price_from ? "From " : ""}
            {eurExact(s.price_eur)}
          </strong>
          {r.serviceMemberDiscountPct > 0 && (
            <span className="muted">
              {" "}· Solvo Plus {s.price_from ? "from " : ""}
              {eurExact(servicePrice(r, s.price_eur, true))}
            </span>
          )}
        </p>
      ) : (
        <p><strong>Price on request</strong></p>
      )}
      {s.needs_visit ? <p className="muted">A short site visit comes first, to confirm the scope and the price.</p> : null}
      {user && !isStaff(user) ? (
        <form method="post" action="/api/services/request">
          <input type="hidden" name="service_id" value={s.id} />
          <button className="btn btn-primary" type="submit">Request this service</button>
        </form>
      ) : !user ? (
        <p>
          <Link className="btn btn-primary" href="/signup">Create a free account to request</Link>
        </p>
      ) : (
        <p className="msg msg-info">
          You are signed in as staff. Clients see a &ldquo;Request this service&rdquo; button here. To start one for a
          client, use <Link href="/admin/jobs/new">New job</Link> in the admin.
        </p>
      )}
      {user?.is_member && s.price_eur !== null ? <p className="muted">Your Solvo Plus price applies automatically.</p> : null}
    </>
  );
}

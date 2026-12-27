import Fold from "@/components/Fold";
import Link from "next/link";
import { formatDateLong, formatDay } from "@/lib/availability";
import { db } from "@/lib/db";

/** A4-07 wishlist (the client's to-do list), A4-09 log of emergency taps, and A9-08 deletion. */
export default async function ClientExtras({ userId, owner, here }: { userId: string; owner: boolean; here: string }) {
  const d = await db();
  const [todo, emerg, u] = await Promise.all([
    d
      .prepare("SELECT t.id, t.text, t.done_at, t.job_id, j.name AS job_name FROM todo_items t LEFT JOIN jobs j ON j.id = t.job_id WHERE t.user_id = ? ORDER BY t.done_at IS NOT NULL, t.created_at DESC")
      .bind(userId)
      .all<{ id: string; text: string; done_at: number | null; job_id: string | null; job_name: string | null }>(),
    d.prepare("SELECT id, channel, handled_at, created_at FROM emergency_contacts WHERE user_id = ? ORDER BY created_at DESC LIMIT 20").bind(userId).all<{ id: string; channel: string; handled_at: number | null; created_at: number }>(),
    d.prepare("SELECT deletion_requested_at, anonymised_at FROM users WHERE id = ?").bind(userId).first<{ deletion_requested_at: number | null; anonymised_at: number | null }>(),
  ]);
  return (
    <>
      <Fold title="Their to-do list" count={(todo.results ?? []).length || null}>
        {!(todo.results ?? []).length ? (
          <p className="muted">Nothing on it.</p>
        ) : (
          <ul>
            {(todo.results ?? []).map((t) => (
              <li key={t.id}>
                {t.done_at ? <s>{t.text}</s> : t.text}
                {t.job_id ? (
                  <>
                    {" "}→ <Link className="mono" href={`/admin/jobs/${t.job_id}`}>{t.job_name}</Link>
                  </>
                ) : !t.done_at ? (
                  <form method="post" action="/api/admin/jobs/create" style={{ display: "inline", marginLeft: 8 }}>
                    <input type="hidden" name="user_id" value={userId} />
                    <input type="hidden" name="todo_id" value={t.id} />
                    <input type="hidden" name="note" value={t.text} />
                    <button className="btn btn-secondary" type="submit">Make job</button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Fold>

      {(emerg.results ?? []).length > 0 && (
        <section className="card">
          <h2>Emergency contacts</h2>
          <ul>
            {(emerg.results ?? []).map((e) => (
              <li key={e.id}>
                {formatDateLong(e.created_at)} — tapped {e.channel === "call" ? "Call" : "WhatsApp"}
                {e.handled_at ? <span className="muted"> · handled</span> : (
                  <form method="post" action="/api/admin/emergency" style={{ display: "inline", marginLeft: 8 }}>
                    <input type="hidden" name="id" value={e.id} />
                    <input type="hidden" name="return_to" value={here} />
                    <button className="btn btn-secondary" type="submit">Mark handled</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {owner && (
        <Fold title="Delete this client&apos;s personal data" id="gdpr" open={!!u?.deletion_requested_at && !u?.anonymised_at}>
          {u?.anonymised_at ? (
            <p className="muted">Done on {formatDay(u.anonymised_at)}.</p>
          ) : (
            <form method="post" action="/api/admin/clients/anonymise">
              <input type="hidden" name="user_id" value={userId} />
              {u?.deletion_requested_at && <p className="msg msg-info">They asked for this on {formatDay(u.deletion_requested_at)}.</p>}
              <p className="muted">
                Removes their name, email, phone, addresses, house details, to-do list and photos, and signs them out. Jobs,
                bills, charges and credit records are kept, as the law requires, under an anonymous name. This cannot be undone.
              </p>
              <label className="checkbox">
                <input type="checkbox" name="confirm" value="1" required />
                <span>I have checked: delete their personal data now</span>
              </label>
              <button className="btn btn-danger" type="submit">Delete personal data</button>
            </form>
          )}
        </Fold>
      )}
    </>
  );
}

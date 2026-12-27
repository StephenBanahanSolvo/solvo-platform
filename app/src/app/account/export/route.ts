import { currentUser } from "@/lib/auth";
import { db, env } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * C13-05, X-05: everything we hold about the signed-in person, as one JSON
 * file. Photos and videos are listed with links (they download through the
 * same access-checked /m route); internal staff notes are not the client's
 * data about themselves and are left out, as are hidden staff media.
 */
export async function GET() {
  const user = await currentUser();
  if (!user) return new Response("Not signed in.", { status: 401 });
  const d = await db();
  const e = await env();
  const q = <T,>(sql: string, ...b: unknown[]) => d.prepare(sql).bind(...b).all<T>().then((r) => r.results ?? []);
  const [profile] = await q<Record<string, unknown>>(
    "SELECT name, email, phone, client_code, is_member, member_since, created_at, consent_at, consent_version FROM users WHERE id = ?",
    user.id,
  );
  const data = {
    exported_at: new Date().toISOString(),
    profile,
    properties: await q("SELECT * FROM properties WHERE user_id = ?", user.id),
    jobs: await q(
      "SELECT id, name, type, status, client_note, access_override, requested_start, confirmed_start, duration_min, report_text, created_at FROM jobs WHERE user_id = ?",
      user.id,
    ),
    job_lines: await q("SELECT l.* FROM job_lines l JOIN jobs j ON j.id = l.job_id WHERE j.user_id = ?", user.id),
    messages: await q("SELECT m.job_id, m.author_name, m.body, m.created_at FROM job_messages m JOIN jobs j ON j.id = m.job_id WHERE j.user_id = ? AND m.visibility = 'client'", user.id),
    todo: await q("SELECT text, done_at, job_id, created_at FROM todo_items WHERE user_id = ?", user.id),
    credit: await q("SELECT kind, amount_eur, expires_at, reason, created_at FROM credit_entries WHERE user_id = ?", user.id),
    charges: await q("SELECT kind, amount_eur, from_credit_eur, due_eur, status, created_at FROM charges WHERE user_id = ?", user.id),
    media: (
      await q<{ id: string; kind: string; caption: string | null; created_at: number }>(
        `SELECT m.id, m.kind, m.caption, m.created_at FROM media m LEFT JOIN jobs j ON j.id = m.job_id
          WHERE m.upload_state = 'complete' AND (m.owner_user_id = ?1 OR (j.user_id = ?1 AND m.client_visible = 1)) AND m.thread_id IS NULL`,
        user.id,
      )
    ).map((m) => ({ ...m, url: `${e.SITE_URL}/m/${m.id}?download=1` })),
  };
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="solvo-my-data.json"`,
      "cache-control": "private, no-store",
    },
  });
}

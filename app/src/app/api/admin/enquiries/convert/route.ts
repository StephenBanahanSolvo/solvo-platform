import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { auditStmt } from "@/lib/audit";
import { isOffice } from "@/lib/authz";
import { db, now, ulid } from "@/lib/db";
import { redirectTo, str } from "@/lib/http";
import { jobName, nextJobSeq } from "@/lib/jobs";

export const dynamic = "force-dynamic";

function clientCode(name: string, seq: number): string {
  const surname = name.trim().split(/\s+/).pop() ?? "SOL";
  const letters = surname.normalize("NFKD").replace(/[^A-Za-z]/g, "").toUpperCase().padEnd(3, "X").slice(0, 3);
  return `${letters}${String(seq).padStart(2, "0")}`;
}

/**
 * A3-06 / C6-09: convert an enquiry into a job. The enquirer becomes a
 * non-member client record if they have none (no password — they can claim
 * the account with "Forgot password" on their own email, and everything here
 * carries over). The enquiry's photos move to the job. Opens A2 to propose.
 */
export async function POST(req: NextRequest) {
  const me = await currentUser();
  if (!me) return redirectTo("/login");
  if (!isOffice(me)) return redirectTo("/dashboard?denied=1");
  const form = await req.formData();
  const id = str(form.get("enquiry_id"));
  const d = await db();
  const e = await d.prepare("SELECT * FROM enquiries WHERE id = ?").bind(id).first<{ id: string; name: string; email: string; phone: string | null; address_text: string | null; description: string | null; job_type: string | null; urgency: string; converted_user_id: string | null; consent_at: number | null }>();
  if (!e) return redirectTo("/admin/requests?tab=enquiries");
  if (e.converted_user_id) return redirectTo(`/admin/enquiries/${id}?error=` + encodeURIComponent("This enquiry has already been converted."));
  const t = now();

  let user = await d
    .prepare("SELECT id, client_code FROM users WHERE id = ?1 OR LOWER(email) = LOWER(?2) ORDER BY id = ?1 DESC LIMIT 1")
    .bind(e.converted_user_id ?? "", e.email)
    .first<{ id: string; client_code: string | null }>();
  const stmts: D1PreparedStatement[] = [];
  if (!user) {
    const seqRow = await d.prepare("SELECT COALESCE(MAX(client_seq), 0) AS n FROM users WHERE id NOT LIKE 'E2E%'").first<{ n: number }>();
    const seq = (seqRow?.n ?? 0) + 1;
    const uid = ulid();
    user = { id: uid, client_code: clientCode(e.name, seq) };
    stmts.push(
      d
        .prepare(
          `INSERT INTO users (id, email, password_hash, name, phone, role, client_seq, client_code, consent_at, consent_version, signup_step)
           VALUES (?, ?, 'unclaimed', ?, ?, 'client', ?, ?, ?, 'enquiry', 0)`,
        )
        .bind(uid, e.email.toLowerCase(), e.name, e.phone, seq, user.client_code, e.consent_at ?? t),
    );
  }
  let prop = await d.prepare("SELECT id FROM properties WHERE user_id = ? ORDER BY created_at LIMIT 1").bind(user.id).first<{ id: string }>();
  if (!prop) {
    prop = { id: ulid() };
    stmts.push(d.prepare("INSERT INTO properties (id, user_id, label, address_text) VALUES (?, ?, 'Home', ?)").bind(prop.id, user.id, e.address_text));
  }
  if (stmts.length) await d.batch(stmts);

  const seq = await nextJobSeq(user.id);
  const jobId = ulid();
  await d.batch([
    d
      .prepare(
        `INSERT INTO jobs (id, user_id, property_id, job_seq, name, status, draft_step, created_by, client_note, is_emergency)
         VALUES (?, ?, ?, ?, ?, 'Draft', 3, ?, ?, ?)`,
      )
      .bind(jobId, user.id, prop.id, seq, jobName(user.client_code, seq), me.id, [e.job_type ? `${e.job_type}:` : "", e.description ?? ""].join(" ").trim() || null, e.urgency === "emergency" ? 1 : 0),
    d.prepare("UPDATE media SET job_id = ?, property_id = ?, owner_user_id = COALESCE(owner_user_id, ?), updated_at = ? WHERE enquiry_id = ?").bind(jobId, prop.id, user.id, t, id),
    d.prepare("UPDATE enquiries SET status = 'handled', handled_at = ?, converted_user_id = ?, updated_at = ? WHERE id = ?").bind(t, user.id, t, id),
    d.prepare("INSERT INTO job_events (id, job_id, from_status, to_status, by_user_id, note) VALUES (?, ?, NULL, 'Draft', ?, 'Converted from an enquiry')").bind(ulid(), jobId, me.id),
    await auditStmt(me, "job", jobId, "create:enquiry", { enquiry: id }),
  ]);
  return redirectTo(`/admin/jobs/${jobId}?ok=` + encodeURIComponent("Converted. Add the lines and send the proposal."));
}

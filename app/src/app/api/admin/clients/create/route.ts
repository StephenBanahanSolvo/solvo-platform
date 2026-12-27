import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { auditStmt } from "@/lib/audit";
import { isOffice } from "@/lib/authz";
import { db, ulid } from "@/lib/db";
import { redirectTo, str } from "@/lib/http";
import { UNCLAIMED } from "@/lib/claim";
import { placeholderEmail } from "@/lib/officerun";

export const dynamic = "force-dynamic";

/** Three letters for the client number: a person's surname, a company's first word. */
function clientCode(name: string, company: boolean, seq: number): string {
  const words = name.trim().split(/\s+/);
  const word = (company ? words[0] : words.pop()) ?? "SOL";
  const letters = word.normalize("NFKD").replace(/[^A-Za-z]/g, "").toUpperCase().padEnd(3, "X").slice(0, 3);
  return `${letters}${String(seq).padStart(2, "0")}`;
}

/**
 * A4-17, A4-18, BR-59: the office adds a client, a person or a company, with
 * a first property. It is office-run (no emails or notifications) and has no
 * password until it is handed over (A4-19, X-25).
 */
export async function POST(req: NextRequest) {
  const me = await currentUser();
  if (!me) return redirectTo("/login");
  if (!isOffice(me)) return redirectTo("/dashboard?denied=1");
  const form = await req.formData();
  const fail = (m: string) => redirectTo("/admin/users/new?error=" + encodeURIComponent(m));

  const company = str(form.get("kind")) === "company";
  const person = str(form.get("name")).slice(0, 120);
  const companyName = str(form.get("company_name")).slice(0, 120);
  const phone = str(form.get("phone")).slice(0, 40) || null;
  const email = str(form.get("email")).toLowerCase().slice(0, 200);
  const nif = str(form.get("nif")).replace(/\s+/g, "").slice(0, 20) || null;
  const label = str(form.get("label")).slice(0, 60) || "Home";
  const address = str(form.get("address")).slice(0, 500);
  const access = str(form.get("access")).slice(0, 1000) || null;

  if (!person) return fail(company ? "Give the contact person's name." : "Give the client's name.");
  if (company && !companyName) return fail("Give the company name, or choose A person.");
  if (!address) return fail("Give the property's address.");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("That email address does not look right.");
  if (nif && !/^\d{9}$/.test(nif)) return fail("A Portuguese NIF has 9 digits.");

  const d = await db();
  if (email) {
    const taken = await d.prepare("SELECT id FROM users WHERE LOWER(email) = ?").bind(email).first<{ id: string }>();
    if (taken) return redirectTo(`/admin/users/${taken.id}?error=` + encodeURIComponent("Someone already has that email address: this is their record."));
  }

  const name = company ? companyName : person;
  const seqRow = await d.prepare("SELECT COALESCE(MAX(client_seq), 0) AS n FROM users WHERE id NOT LIKE 'E2E%'").first<{ n: number }>();
  const seq = (seqRow?.n ?? 0) + 1;
  const id = ulid();
  const code = clientCode(name, company, seq);
  await d.batch([
    d
      .prepare(
        `INSERT INTO users (id, email, password_hash, name, phone, nif, role, client_seq, client_code, consent_version, signup_step,
                            office_run, is_company, contact_name)
         VALUES (?, ?, ?, ?, ?, ?, 'client', ?, ?, 'office', 3, 1, ?, ?)`,
      )
      .bind(id, email || placeholderEmail(id), UNCLAIMED, name, phone, nif, seq, code, company ? 1 : 0, company ? person : null),
    d.prepare("INSERT INTO properties (id, user_id, label, address_text, access_notes) VALUES (?, ?, ?, ?, ?)").bind(ulid(), id, label, address, access),
    await auditStmt(me, "user", id, "create:office_run", { company, code }),
  ]);
  return redirectTo(`/admin/users/${id}?ok=` + encodeURIComponent(`${name} added as ${code}. Add a job when you are ready.`));
}

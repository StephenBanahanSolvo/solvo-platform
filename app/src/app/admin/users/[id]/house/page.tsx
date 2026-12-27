import Link from "next/link";
import { isOffice } from "@/lib/authz";
import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import HouseProfile from "@/components/HouseProfile";
import { loadHouse } from "@/lib/house";

export const dynamic = "force-dynamic";
export const metadata = { title: "House profile" };

/**
 * The admin's read-only view of one person's house profile.
 *
 * Same component as the client's own /house, with `readOnly` — Steve sees
 * exactly what they filled in, in the order they filled it in, and the page
 * renders no form, no uploader and no delete control at all.
 *
 * Photos come through /m/[id], which already serves an owner or an admin.
 */
export default async function AdminPersonHousePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (!isOffice(user)) redirect("/dashboard?denied=1");

  const { id } = await params;
  const d = await db();
  const client = await d
    .prepare(
      "SELECT id, name, email, phone, role, client_code, is_member FROM users WHERE id = ?",
    )
    .bind(id)
    .first<{
      id: string;
      name: string | null;
      email: string;
      phone: string | null;
      role: string;
      client_code: string | null;
      is_member: number;
    }>();
  if (!client) notFound();

  const data = await loadHouse(client.id);

  return (
    <div className="stack">
      <Link className="backlink" href={`/admin/users/${client.id}`}>
        <span aria-hidden="true">&larr;</span> Back to {client.name ?? client.email}
      </Link>

      <div>
        <h1>{client.name ?? client.email}</h1>
        <p className="muted">
          {client.client_code ? <span className="mono">{client.client_code}</span> : null}
          {client.client_code ? " · " : ""}
          {client.email}
          {client.phone ? ` · ${client.phone}` : ""}
          {client.role === "admin"
            ? " · Staff"
            : client.is_member
              ? " · Solvo Plus"
              : " · Solvo Free"}
        </p>
        <div className="msg msg-info" role="status">
          This is their house profile as they see it. It cannot be edited from
          here — {client.role === "admin" ? "they" : "the client"} must change
          anything that is wrong.
        </div>
      </div>

      {data ? (
        <HouseProfile data={data} readOnly />
      ) : (
        <div className="card empty">
          <p>No house profile yet.</p>
        </div>
      )}
    </div>
  );
}

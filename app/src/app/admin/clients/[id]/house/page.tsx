import { redirect } from "next/navigation";

/** Renamed to /admin/users/[id]/house. */
export default async function MovedClientHouse({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/admin/users/${id}/house`);
}

import { redirect } from "next/navigation";

/** Renamed to /admin/users/[id]. */
export default async function MovedClientRecord({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/admin/users/${id}`);
}

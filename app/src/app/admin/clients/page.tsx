import { redirect } from "next/navigation";

/** Renamed to /admin/users once staff accounts became browsable too. */
export default function MovedClientsList() {
  redirect("/admin/users?role=clients");
}

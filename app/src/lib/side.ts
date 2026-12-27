import { cookies } from "next/headers";
import type { User } from "./auth";
import { isOffice, isStaff, staffRole } from "./authz";

/**
 * B-26, B-27: staff work on the admin side by default and can switch to
 * their own client side (their own house, jobs and membership). The choice
 * is a plain cookie: it only decides which menu and home page show, never
 * what anyone may see — every page still checks access itself.
 */
export const SIDE_COOKIE = "solvo_side";

export async function onClientSide(user: User | null): Promise<boolean> {
  if (!user || !isStaff(user)) return true;
  return (await cookies()).get(SIDE_COOKIE)?.value === "client";
}

/** Where a staff member's own side starts: Today for the office, their Today list for technicians. */
export function staffHome(user: User): string {
  return isOffice(user) ? "/admin" : "/work";
}

export const ROLE_WORDS: Record<string, string> = { owner: "Owner", office: "Office", technician: "Technician" };

export function roleWord(user: User): string {
  const r = staffRole(user);
  return r ? ROLE_WORDS[r] : "Client";
}

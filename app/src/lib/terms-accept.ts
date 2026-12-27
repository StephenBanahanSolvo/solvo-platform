import { db, now } from "@/lib/db";
import { TERMS_VERSION } from "@/lib/terms";
import { audit } from "@/lib/audit";
import type { User } from "@/lib/auth";

/** X-19: record that this person accepted the current terms, with the date. */
export async function acceptTerms(user: Pick<User, "id" | "name" | "email" | "terms_version">, how: string): Promise<void> {
  if (user.terms_version === TERMS_VERSION) return;
  await (await db())
    .prepare("UPDATE users SET terms_version = ?, terms_accepted_at = ? WHERE id = ?")
    .bind(TERMS_VERSION, now(), user.id)
    .run();
  await audit(user, "user", user.id, "terms_accepted", { version: TERMS_VERSION, how });
}

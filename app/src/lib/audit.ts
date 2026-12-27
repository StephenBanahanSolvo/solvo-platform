import type { User } from "./auth";
import { db, ulid } from "./db";

/**
 * B-19, A9-09: every change to jobs, money, settings, people and deletions is
 * written here — who, what, when. One writer, so a route cannot "forget".
 *
 * Returns the prepared statement rather than running it, so a caller can put
 * it in the same `d.batch([...])` as the change it records: the change and its
 * audit row land together or not at all.
 */
export async function auditStmt(
  actor: Pick<User, "id" | "name" | "email"> | null,
  entity: string,
  entityId: string | null,
  action: string,
  detail?: unknown,
): Promise<D1PreparedStatement> {
  const d = await db();
  return d
    .prepare(
      `INSERT INTO audit_log (id, actor_id, actor_name, entity, entity_id, action, detail)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      ulid(),
      actor?.id ?? null,
      actor ? (actor.name ?? actor.email) : "system",
      entity,
      entityId,
      action,
      detail === undefined ? null : JSON.stringify(detail),
    );
}

export async function audit(
  actor: Pick<User, "id" | "name" | "email"> | null,
  entity: string,
  entityId: string | null,
  action: string,
  detail?: unknown,
): Promise<void> {
  await (await auditStmt(actor, entity, entityId, action, detail)).run();
}

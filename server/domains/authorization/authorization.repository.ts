import { and, eq } from "drizzle-orm";
import type { Db } from "../../database/client.ts";
import { users, permissions } from "../../database/schema/index.ts";
import { required } from "../../errors.ts";
import { UserRole } from "../../../shared/enums/user-role.enum.ts";
import type { UserPermission } from "../../../shared/enums/user-permission.enum.ts";

export function lockAdmins(db: Db) {
  return db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.role, UserRole.ADMIN))
    .orderBy(users.id)
    .for("update");
}
export async function listAccounts(db: Db) {
  const accounts = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
    })
    .from(users)
    .orderBy(users.name, users.id);
  const grants = await db
    .select({ user: permissions.user, permission: permissions.permission })
    .from(permissions);
  const byUser = new Map<string, UserPermission[]>();
  for (const { user, permission } of grants)
    byUser.set(user, [...(byUser.get(user) ?? []), permission]);
  return accounts.map((account) => ({
    ...account,
    permissions: byUser.get(account.id) ?? [],
  }));
}
export async function setRole(db: Db, user: string, role: UserRole) {
  required(
    await db
      .update(users)
      .set({ role })
      .where(eq(users.id, user))
      .returning({ id: users.id }),
  );
}
export async function setPermission(
  db: Db,
  user: string,
  permission: UserPermission,
  grantedBy: string,
  enabled: boolean,
) {
  required(
    await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, user))
      .for("update"),
  );
  if (enabled)
    await db
      .insert(permissions)
      .values({ user, permission, grantedBy })
      .onConflictDoNothing();
  else
    await db
      .delete(permissions)
      .where(
        and(eq(permissions.user, user), eq(permissions.permission, permission)),
      );
}

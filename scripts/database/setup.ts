import { sql } from "drizzle-orm";
import type { Db } from "../../server/database/client.ts";
import { appState, users } from "../../server/database/schema/index.ts";
import { v7 } from "../../server/ids.ts";
import { UserRole } from "../../shared/enums/user-role.enum.ts";
import { ensure } from "../../server/errors.ts";
import {
  createAccount,
  findUser,
  type AccountIdentity,
} from "../../server/domains/accounts/account.repository.ts";

export const migrationConfig = {
  migrationsFolder: "server/database/migrations",
  migrationsSchema: "meal_buddy",
};
export async function initialize(db: Db) {
  await db.insert(appState).values({ generation: v7() }).onConflictDoNothing();
}
export async function bootstrap(db: Db, identity: AccountIdentity) {
  await db.execute(
    sql`lock table meal_buddy.users in share row exclusive mode`,
  );
  const account = await findUser(db, identity.subject);
  if (account?.role === UserRole.ADMIN) return account.id;
  const [existing] = await db.select({ id: users.id }).from(users).limit(1);
  ensure(!existing, "L’initialisation est réservée au premier compte.");
  return createAccount(db, identity, UserRole.ADMIN);
}

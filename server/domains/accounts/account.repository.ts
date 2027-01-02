import { and, eq } from "drizzle-orm";
import { identities, users } from "../../database/schema/index.ts";
import type { Db } from "../../database/client.ts";
import { v7 } from "../../ids.ts";
import { personal } from "../families/family.repository.ts";
import { UserRole } from "../../../shared/enums/user-role.enum.ts";
import { AUTH_PROVIDER } from "../../adapters/identity-provider.ts";
export function matchesIdentity(subject: string) {
  return and(
    eq(identities.provider, AUTH_PROVIDER),
    eq(identities.subject, subject),
  );
}
export interface AccountIdentity {
  subject: string;
  email: string;
  name: string;
}
export async function findUser(db: Db, subject: string) {
  const [user] = await db
    .select({ id: users.id, role: users.role, email: users.email })
    .from(identities)
    .innerJoin(users, eq(users.id, identities.user))
    .where(matchesIdentity(subject));
  return user;
}
export async function createAccount(
  db: Db,
  identity: AccountIdentity,
  role = UserRole.USER,
) {
  const id = v7();
  await db
    .insert(users)
    .values({ id, email: identity.email, name: identity.name, role });
  await db
    .insert(identities)
    .values({ provider: AUTH_PROVIDER, subject: identity.subject, user: id });
  await personal(db, id, true);
  return id;
}
export async function updateEmail(db: Db, id: string, email: string) {
  await db.update(users).set({ email }).where(eq(users.id, id));
}

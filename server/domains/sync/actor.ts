import { and, eq } from "drizzle-orm";
import type { Db } from "../../database/client.ts";
import {
  books,
  users,
  members,
  identities,
  permissions,
  deployment,
} from "../../database/schema/index.ts";
import { ensure, required } from "../../errors.ts";

export const INVITE_PERMISSION = "invite_users";
export async function current(db: Db, subject: string, expected?: string) {
  const query = db
    .select({
      person: users.id,
      space: books.id,
      email: users.email,
      name: users.name,
      manager: books.manager,
      family: books.family,
      revision: books.revision,
      stamp: books.stamp,
      generation: deployment.generation,
      inviteUser: permissions.user,
    })
    .from(identities)
    .innerJoin(users, eq(users.id, identities.user))
    .innerJoin(
      members,
      and(eq(members.person, users.id), eq(members.active, true)),
    )
    .innerJoin(books, eq(books.id, members.book))
    .crossJoin(deployment)
    .leftJoin(
      permissions,
      and(
        eq(permissions.user, users.id),
        eq(permissions.permission, INVITE_PERMISSION),
      ),
    )
    .where(
      and(
        eq(identities.provider, "supabase"),
        eq(identities.subject, subject),
        eq(users.confirmed, true),
      ),
    );
  const actor = required(
    await (expected ? query.for("update", { of: [books, members] }) : query),
  );
  ensure(
    !expected || actor.space === expected,
    "Le carnet actif a changé.",
    409,
  );
  const { manager, inviteUser, ...profile } = actor;
  return {
    ...profile,
    owner: manager === actor.person,
    canInvite: !!inviteUser,
  };
}
export type Actor = Awaited<ReturnType<typeof current>>;
export async function activeMembers(db: Db, book: string) {
  const rows = await db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .innerJoin(members, eq(members.person, users.id))
    .where(and(eq(members.book, book), eq(members.active, true)))
    .orderBy(users.name);
  return rows.map((u) => ({ id: u.id, label: u.name + " · " + u.email }));
}

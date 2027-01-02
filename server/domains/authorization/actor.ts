import { matchesIdentity } from "../accounts/account.repository.ts";
import { and, eq } from "drizzle-orm";
import type { Db } from "../../database/client.ts";
import {
  cookbooks,
  users,
  members,
  identities,
  permissions,
  appState,
} from "../../database/schema/index.ts";
import { ensure } from "../../errors.ts";

import { UserPermission } from "../../../shared/enums/user-permission.enum.ts";
import { CookbookRole } from "../../../shared/enums/cookbook-role.enum.ts";
import { hasPermission, isCookbookOwner } from "./authorization.service.ts";
export async function getCurrentActor(
  db: Db,
  subject: string,
  expected?: string,
) {
  if (expected) {
    const [active] = await db
      .select({ id: cookbooks.id })
      .from(cookbooks)
      .innerJoin(members, eq(members.book, cookbooks.id))
      .innerJoin(identities, eq(identities.user, members.person))
      .where(
        and(
          eq(cookbooks.id, expected),
          eq(members.active, true),
          matchesIdentity(subject),
        ),
      )
      .for("update");
    ensure(active, "Le carnet actif a changé.", 409);
  }
  const rows = await db
    .select({
      person: users.id,
      role: users.role,
      cookbookType: cookbooks.type,
      space: cookbooks.id,
      email: users.email,
      name: users.name,
      ownerId: cookbooks.ownerId,
      family: cookbooks.family,
      revision: cookbooks.revision,
      stamp: cookbooks.stamp,
      generation: appState.generation,
      grant: permissions.permission,
    })
    .from(identities)
    .innerJoin(users, eq(users.id, identities.user))
    .innerJoin(
      members,
      and(eq(members.person, users.id), eq(members.active, true)),
    )
    .innerJoin(cookbooks, eq(cookbooks.id, members.book))
    .crossJoin(appState)
    .leftJoin(permissions, eq(permissions.user, users.id))
    .where(matchesIdentity(subject));
  // The provider identity, active membership and generation are unique.
  // An account can have several explicit permissions.

  const actor = rows[0];
  ensure(actor, "Compte introuvable.", 404);
  const { ownerId, grant: _, ...profile } = actor;
  const access = {
    role: profile.role,
    permissions: rows.flatMap((row) => (row.grant ? [row.grant] : [])),
  };
  const cookbookRole =
    ownerId === actor.person ? CookbookRole.OWNER : CookbookRole.MEMBER;
  return {
    ...profile,
    ...access,
    cookbookRole,
    owner: isCookbookOwner({ cookbookRole }),
    canInvite: hasPermission(access, UserPermission.INVITE_USERS),
  };
}
export type Actor = Awaited<ReturnType<typeof getCurrentActor>>;

import { CookbookType } from "../../../shared/enums/cookbook-type.enum.ts";
import { and, eq, isNull, gt, or, sql, exists } from "drizzle-orm";
import type { Db } from "../../database/client.ts";
import {
  users,
  permissions,
  cookbooks,
  members,
  invitations,
} from "../../database/schema/index.ts";
import { v7, digest } from "../../ids.ts";
import { ensure, required } from "../../errors.ts";
import { UserPermission } from "../../../shared/enums/user-permission.enum.ts";
import { hasPermission } from "../authorization/authorization.service.ts";
import type { Actor } from "../authorization/actor.ts";

export async function issueSignupInvitation(db: Db, actor: Actor) {
  ensure(actor.canInvite);
  return issueInvitation(db, actor, null);
}

export async function issueInvitation(
  db: Db,
  actor: Actor,
  book: string | null,
) {
  const code = v7();
  await db.insert(invitations).values({
    digest: digest(code),
    book,
    issuer: actor.person,
    expires: sql`now()+interval '7 days'`,
    allowsSignup: actor.canInvite,
  });
  return code;
}
function validInvitation(token: string) {
  return and(
    eq(invitations.digest, digest(token)),

    gt(invitations.expires, sql`now()`),
  );
}
const managedBook = and(
  eq(cookbooks.id, invitations.book),
  eq(cookbooks.ownerId, invitations.issuer),
);
export async function preview(db: Db, token: string) {
  const [row] = await db
    .select({
      name: cookbooks.family,
      allowsSignup: invitations.allowsSignup,
      role: users.role,
      grant: permissions.permission,
    })
    .from(invitations)
    .innerJoin(cookbooks, managedBook)
    .innerJoin(users, eq(users.id, invitations.issuer))
    .leftJoin(
      permissions,
      and(
        eq(permissions.user, invitations.issuer),
        eq(permissions.permission, UserPermission.INVITE_USERS),
      ),
    )
    .where(validInvitation(token));
  return row
    ? { name: row.name, canSignup: row.allowsSignup && canRegister(row) }
    : null;
}
async function join(db: Db, person: string, book: string) {
  required(
    await db
      .update(members)
      .set({ active: false })
      .where(
        and(
          eq(members.person, person),
          eq(members.active, true),
          eq(members.personal, true),
        ),
      )
      .returning({ person: members.person }),
  );
  await db
    .insert(members)
    .values({ book, person, personal: false, active: true });
}
export async function accept(db: Db, actor: Actor, code: string) {
  ensure(actor.cookbookType === CookbookType.PERSONAL);
  const { book } = required(
    await db
      .delete(invitations)
      .where(
        and(
          validInvitation(code),
          exists(
            db.select({ id: cookbooks.id }).from(cookbooks).where(managedBook),
          ),
          or(
            isNull(invitations.email),
            sql`lower(${invitations.email})=lower(${actor.email})`,
          ),
        ),
      )
      .returning({ book: invitations.book }),
  );
  ensure(book);
  await join(db, actor.person, book);
}

function canRegister(issuer: {
  role: typeof users.$inferSelect.role;
  grant: UserPermission | null;
}) {
  return hasPermission(
    { role: issuer.role, permissions: issuer.grant ? [issuer.grant] : [] },
    UserPermission.INVITE_USERS,
  );
}
export async function acceptSignup(
  db: Db,
  code: string,
  family: boolean,
  identity: { email: string },
  create: () => Promise<string>,
) {
  const [available] = await db
    .select({ id: invitations.digest })
    .from(invitations)
    .where(validInvitation(code))
    .for("update");
  ensure(available, "Invitation invalide ou expirée.");
  const [invitation] = await db
    .select({
      book: invitations.book,
      role: users.role,
      grant: permissions.permission,
    })
    .from(invitations)
    .innerJoin(users, eq(users.id, invitations.issuer))
    .leftJoin(
      permissions,
      and(
        eq(permissions.user, users.id),
        eq(permissions.permission, UserPermission.INVITE_USERS),
      ),
    )
    .where(
      and(
        validInvitation(code),
        eq(invitations.allowsSignup, true),
        family
          ? exists(
              db
                .select({ id: cookbooks.id })
                .from(cookbooks)
                .where(managedBook),
            )
          : isNull(invitations.book),
        or(
          isNull(invitations.email),
          sql`lower(${invitations.email})=lower(${identity.email})`,
        ),
      ),
    );
  ensure(
    invitation && canRegister(invitation),
    "Invitation invalide ou expirée.",
  );
  const user = await create();
  if (invitation.book) await join(db, user, invitation.book);
  await db.delete(invitations).where(eq(invitations.digest, digest(code)));
  return user;
}

import { and, eq, isNull, gt, or, sql, exists } from "drizzle-orm";
import type { Db } from "../../database/client.ts";
import {
  users,
  identities,
  permissions,
  books,
  members,
  invitations,
} from "../../database/schema/index.ts";
import { v7, digest } from "../../ids.ts";
import { ensure, required } from "../../errors.ts";
import { INVITE_PERMISSION, type Actor } from "../sync/actor.ts";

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
    expires: sql`now()+interval '24 hours'`,
    allowsSignup: actor.canInvite,
  });
  return code;
}
function validInvitation(token: string) {
  return and(
    eq(invitations.digest, digest(token)),
    isNull(invitations.reserved),
    gt(invitations.expires, sql`now()`),
  );
}
const managedBook = and(
  eq(books.id, invitations.book),
  eq(books.manager, invitations.issuer),
);
export async function preview(db: Db, token: string) {
  const [row] = await db
    .select({
      name: books.family,
      allowsSignup: invitations.allowsSignup,
      canInvite: permissions.user,
    })
    .from(invitations)
    .innerJoin(books, managedBook)
    .leftJoin(
      permissions,
      and(
        eq(permissions.user, invitations.issuer),
        eq(permissions.permission, INVITE_PERMISSION),
      ),
    )
    .where(validInvitation(token));
  return row
    ? { name: row.name, canSignup: row.allowsSignup && !!row.canInvite }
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
  ensure(!actor.family);
  const { book } = required(
    await db
      .delete(invitations)
      .where(
        and(
          validInvitation(code),
          exists(db.select({ id: books.id }).from(books).where(managedBook)),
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
export async function confirmReservation(db: Db, subject: string) {
  const user = required(
    await db
      .select({ id: users.id })
      .from(users)
      .innerJoin(identities, eq(identities.user, users.id))
      .where(
        and(
          eq(identities.provider, "supabase"),
          eq(identities.subject, subject),
        ),
      )
      .for("update"),
  );
  const [invite] = await db
    .delete(invitations)
    .where(eq(invitations.reserved, user.id))
    .returning({ book: invitations.book, issuer: invitations.issuer });
  if (invite?.book) {
    ensure(invite.issuer);
    required(
      await db
        .select({ id: books.id })
        .from(books)
        .where(
          and(eq(books.id, invite.book), eq(books.manager, invite.issuer)),
        ),
    );
    await join(db, user.id, invite.book);
  }
  await db.update(users).set({ confirmed: true }).where(eq(users.id, user.id));
}

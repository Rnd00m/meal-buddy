import { CookbookType } from "../../../shared/enums/cookbook-type.enum.ts";
import { and, eq, ne, inArray } from "drizzle-orm";
import type { Db } from "../../database/client.ts";
import {
  cookbooks,
  users,
  members,
  changes,
  history,
  media,
  cleanup,
  invitations,
} from "../../database/schema/index.ts";
import { v7 } from "../../ids.ts";
import { ensure, required } from "../../errors.ts";

export async function personal(db: Db, person: string, active: boolean) {
  const book = v7();
  await db
    .insert(cookbooks)
    .values({ id: book, family: "", ownerId: person, stamp: v7() });
  await db.insert(members).values({ book, person, personal: true, active });
  return book;
}
export async function personalBook(db: Db, person: string) {
  return required(
    await db
      .select({ book: members.book })
      .from(members)
      .where(and(eq(members.person, person), eq(members.personal, true))),
  ).book;
}
export async function requireEmpty(db: Db, book: string) {
  const [entry] = await db
    .select({ id: changes.id })
    .from(changes)
    .where(and(eq(changes.book, book), eq(changes.deleted, false)))
    .limit(1);
  const [file] = await db
    .select({ id: media.id })
    .from(media)
    .where(eq(media.book, book))
    .limit(1);
  const [item] = await db
    .select({ name: history.name })
    .from(history)
    .where(eq(history.book, book))
    .limit(1);
  ensure(
    !entry && !file && !item,
    "Le carnet personnel contient des données.",
    409,
  );
}
export async function dissolve(db: Db, book: string, owner: string) {
  const hidden = await personalBook(db, owner);
  await requireEmpty(db, hidden);
  await db.delete(cookbooks).where(eq(cookbooks.id, hidden));
  const former = await db
    .delete(members)
    .where(and(eq(members.book, book), ne(members.person, owner)))
    .returning({ person: members.person });
  if (former.length)
    await db
      .update(members)
      .set({ active: true })
      .where(
        and(
          inArray(
            members.person,
            former.map((m) => m.person),
          ),
          eq(members.personal, true),
        ),
      );
  await db
    .update(members)
    .set({ personal: true })
    .where(eq(members.book, book));
  await db
    .update(cookbooks)
    .set({ family: "", type: CookbookType.PERSONAL })
    .where(eq(cookbooks.id, book));
  await db.delete(invitations).where(eq(invitations.book, book));
}
export async function transferOwnership(db: Db, book: string, person: string) {
  const [successor] = await db
    .select({ person: members.person })
    .from(members)
    .innerJoin(users, eq(users.id, members.person))
    .where(
      and(
        eq(members.book, book),

        ne(members.person, person),
      ),
    )
    .orderBy(members.joined, members.person)
    .limit(1)
    .for("update");
  ensure(successor, "Dernier membre de la famille.", 409);
  await db
    .update(cookbooks)
    .set({ ownerId: successor.person, stamp: v7() })
    .where(eq(cookbooks.id, book));
}
export async function deletePersonal(db: Db, book: string, person: string) {
  const files = await db
    .select({ objectKey: media.objectKey })
    .from(media)
    .where(eq(media.book, book));
  if (files.length)
    await db.insert(cleanup).values(files).onConflictDoNothing();
  await db.delete(cookbooks).where(eq(cookbooks.id, book));
  await db.delete(users).where(eq(users.id, person));
}

export async function convertPersonalBook(
  db: Db,
  book: string,
  person: string,
  title: string,
) {
  await db
    .update(cookbooks)
    .set({ family: title, type: CookbookType.FAMILY })
    .where(eq(cookbooks.id, book));
  await db
    .update(members)
    .set({ personal: false })
    .where(and(eq(members.book, book), eq(members.person, person)));
  await personal(db, person, false);
}

export async function detachMember(db: Db, book: string, person: string) {
  required(
    await db
      .delete(members)
      .where(
        and(
          eq(members.book, book),
          eq(members.person, person),
          eq(members.personal, false),
        ),
      )
      .returning({ person: members.person }),
  );
  await db
    .update(members)
    .set({ active: true })
    .where(and(eq(members.person, person), eq(members.personal, true)));
}

export async function refreshFamily(db: Db, book: string) {
  await db.update(cookbooks).set({ stamp: v7() }).where(eq(cookbooks.id, book));
}

export async function lockBook(db: Db, book: string) {
  required(
    await db
      .select({ id: cookbooks.id })
      .from(cookbooks)
      .where(eq(cookbooks.id, book))
      .for("update"),
  );
}

export async function activeMembers(db: Db, book: string) {
  const rows = await db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .innerJoin(members, eq(members.person, users.id))
    .where(and(eq(members.book, book), eq(members.active, true)))
    .orderBy(users.name);
  return rows.map((u) => ({ id: u.id, label: u.name + " · " + u.email }));
}

import { and, eq, gt, sql } from "drizzle-orm";
import type { Db } from "../../database/client.ts";
import {
  changes,
  cookbooks,
  basketView,
  recipeView,
  tags,
  favorites,
} from "../../database/schema/index.ts";
import type { Snapshot, Change } from "../../../shared/api.ts";
import { v7 } from "../../ids.ts";
import { required } from "../../errors.ts";
import { activeMembers } from "../families/family.repository.ts";
import type { Actor } from "../authorization/actor.ts";
import { suggestions } from "../baskets/basket.repository.ts";
import { ingredientNames } from "../ingredients/ingredient.repository.ts";

async function changedRows(
  db: Db,
  actor: Actor,
  since?: number,
): Promise<Change[]> {
  const rows = await db
    .select({
      id: changes.id,
      created: changes.created,
      kind: changes.kind,
      deleted: changes.deleted,
      recipe: recipeView.data,
      basket: basketView.data,
      favorite: favorites.person,
      name: tags.name,
      color: tags.color,
      position: tags.position,
    })
    .from(changes)
    .leftJoin(
      recipeView,
      and(eq(recipeView.id, changes.id), eq(recipeView.book, changes.book)),
    )
    .leftJoin(
      favorites,
      and(
        eq(favorites.recipe, recipeView.id),
        eq(favorites.person, actor.person),
      ),
    )
    .leftJoin(
      basketView,
      and(eq(basketView.id, changes.id), eq(basketView.book, changes.book)),
    )
    .leftJoin(tags, and(eq(tags.id, changes.id), eq(tags.book, changes.book)))
    .where(
      and(
        eq(changes.book, actor.space),
        since === undefined
          ? eq(changes.deleted, false)
          : gt(changes.revision, since),
      ),
    )
    .orderBy(changes.created);
  return rows.map((r): Change => {
    const { id, created, kind, deleted } = r;
    if (kind === "recipes")
      return {
        id,
        created,
        kind,
        body:
          !deleted && r.recipe
            ? { id, ...r.recipe, isFavorite: !!r.favorite }
            : null,
      };
    if (kind === "baskets")
      return {
        id,
        created,
        kind,
        body: !deleted && r.basket ? { id, ...r.basket } : null,
      };
    return {
      id,
      created,
      kind,
      body:
        !deleted && r.name !== null && r.color !== null
          ? {
              id,
              name: r.name,
              color: r.color,
              position: r.position ?? undefined,
            }
          : null,
    };
  });
}
export async function snapshot(
  db: Db,
  actor: Actor,
  known?: string,
  since = 0,
): Promise<Snapshot> {
  const { person, space, ...profile } = actor;
  const members = await activeMembers(db, space);
  return {
    ...profile,
    accountId: person,
    space,
    members: members.map((m) => m.label),
    memberKeys:
      actor.owner && actor.family
        ? Object.fromEntries(
            members.filter((m) => m.id !== person).map((m) => [m.label, m.id]),
          )
        : null,
    changes: await changedRows(
      db,
      actor,
      known === space && since <= actor.revision ? since : undefined,
    ),
    shoppingHistory: await suggestions(db, space),
    ingredientHistory: await ingredientNames(db, space),
  };
}
export async function touch(
  db: Db,
  book: string,
  kind: Change["kind"],
  id: string,
  deleted = false,
) {
  const stamp = v7();
  const { revision } = required(
    await db
      .update(cookbooks)
      .set({ revision: sql`${cookbooks.revision}+1`, stamp })
      .where(eq(cookbooks.id, book))
      .returning({ revision: cookbooks.revision }),
  );
  await db
    .insert(changes)
    .values({ book, id, kind, revision, deleted })
    .onConflictDoUpdate({
      target: [changes.book, changes.id],
      set: { revision, deleted },
    });
  return stamp;
}

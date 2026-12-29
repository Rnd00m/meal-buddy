import { eq, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { ingredientKey } from "../../shared/ingredients.ts";
import {
  recipePhotos,
  type Card,
  type Basket,
  type RecipeTag,
} from "../../shared/model.ts";
import { splitSteps } from "../../shared/steps.ts";
import * as schema from "./schema.ts";

type Database = PgDatabase<PgQueryResultHKT>;
type LegacyRow = { id: string; created: string; revision: string } & (
  | { kind: "recipes"; body: Card | null }
  | { kind: "baskets"; body: Basket | null }
  | { kind: "tags"; body: RecipeTag | null }
);
type Profile = { id: string; name: string; email: string; space: string };

// Called inside one transaction. Keep the catalogue and its identifiers across
// replays, including ingredients no longer used by an active recipe.
export async function projectSpace(tx: Database, space: string) {
  const [source] = await tx
    .select({
      family: sql<string>`family`,
      revision: sql<number>`revision`.mapWith(Number),
      history: sql<string[]>`shopping_history`,
    })
    .from(sql`meal_buddy.spaces`)
    .where(sql`id=${space}`)
    .for("update");
  if (!source) throw new Error("Carnet absent");
  const { family, revision, history } = source;
  await tx
    .insert(schema.spaces)
    .values({ id: space, family, revision })
    .onConflictDoUpdate({
      target: schema.spaces.id,
      set: { family, revision },
    });
  const members = await tx
    .select({
      id: sql<string>`p.id`,
      name: sql<string>`p.name`,
      email: sql<string>`a.email`,
      space: sql<string>`p.space`,
    })
    .from(sql`meal_buddy.profiles p join auth.users a on a.id=p.id`)
    .where(sql`p.space=${space}`);
  await tx
    .delete(schema.memberships)
    .where(eq(schema.memberships.space, space));
  const emails = new Map<string, string>();
  for (const member of members satisfies Profile[]) {
    const { id, name, email } = member;
    await tx
      .insert(schema.users)
      .values({ id, name, email })
      .onConflictDoUpdate({ target: schema.users.id, set: { name, email } });
    await tx
      .insert(schema.memberships)
      .values({ userId: id, space, owner: id === space })
      .onConflictDoUpdate({
        target: schema.memberships.userId,
        set: { space, owner: id === space },
      });
    emails.set(email.toLowerCase(), id);
  }
  const rows = (await tx
    .select({
      id: sql<string>`id`,
      kind: sql<string>`kind`,
      body: sql<unknown>`body`,
      created: sql<string>`created`,
      revision: sql<string>`revision`,
    })
    .from(sql`meal_buddy.items`)
    .where(sql`space=${space}`)
    .orderBy(sql`created`)) as LegacyRow[];
  // The target is a private staging schema. Never modify the source.
  const existing = await tx
    .select({
      id: schema.manualItems.id,
      name: schema.manualItems.name,
      basket: schema.manualItems.basketId,
    })
    .from(schema.manualItems)
    .innerJoin(
      schema.baskets,
      eq(schema.baskets.id, schema.manualItems.basketId),
    )
    .where(eq(schema.baskets.space, space));
  const manualIds = new Map(existing.map((i) => [i.basket + i.name, i.id]));
  for (const table of [
    schema.baskets,
    schema.recipes,
    schema.tags,
    schema.history,
    schema.changes,
  ])
    await tx.delete(table).where(eq(table.space, space));
  if (history.length)
    await tx
      .insert(schema.history)
      .values(history.map((name, position) => ({ name, space, position })));
  const names = new Map<string, string>();
  for (const row of rows) {
    await tx.insert(schema.changes).values({
      id: row.id,
      space,
      kind: row.kind,
      revision: Number(row.revision),
      created: Number(row.created),
      deleted: !row.body,
    });
    if (!row.body) continue;
    if (row.kind === "tags") {
      const { name, color, position } = row.body;
      await tx
        .insert(schema.tags)
        .values({ id: row.id, space, name, color, position });
    }
    if (row.kind === "recipes")
      for (const { name } of row.body.ingredients) {
        const key = ingredientKey(name);
        if (!names.has(key)) names.set(key, name);
      }
  }
  if (names.size)
    await tx
      .insert(schema.ingredients)
      .values([...names].map(([key, name]) => ({ space, name, key })))
      .onConflictDoNothing();
  const catalog = await tx
    .select()
    .from(schema.ingredients)
    .where(eq(schema.ingredients.space, space));
  const ids = new Map(catalog.map((i) => [i.key, i.id]));
  let lines = 0;
  for (const row of rows) {
    if (row.kind !== "recipes" || !row.body) continue;
    const r = row.body,
      recipeId = row.id;
    const {
      title,
      category,
      servings,
      minutes,
      prepMinutes,
      cookMinutes,
      description,
      descriptionHtml,
    } = r;
    await tx.insert(schema.recipes).values({
      id: recipeId,
      space,
      title,
      category,
      servings,
      minutes,
      prepMinutes,
      cookMinutes,
      description,
      descriptionHtml,
    });
    const ingredients = r.ingredients.map(({ unit, qty, name }, position) => ({
      space,
      recipeId,
      position,
      ingredientId: ids.get(ingredientKey(name))!,
      unit,
      qty,
      name,
    }));
    if (ingredients.length) await tx.insert(schema.lines).values(ingredients);
    lines += ingredients.length;
    const steps = splitSteps(r.steps);
    if (steps.length)
      await tx
        .insert(schema.steps)
        .values(steps.map((body, position) => ({ body, position, recipeId })));
    const photos = recipePhotos(r);
    if (photos.length)
      await tx
        .insert(schema.photos)
        .values(photos.map((path, position) => ({ path, position, recipeId })));
    if (r.tagIds?.length)
      await tx
        .insert(schema.recipeTags)
        .values(
          r.tagIds.map((tagId, position) => ({ tagId, position, recipeId })),
        );
    for (const email of r.fans ?? []) {
      const userId = emails.get(email.toLowerCase());
      if (!userId)
        throw new Error("Favori sans membre correspondant pour " + recipeId);
      await tx.insert(schema.favorites).values({ recipeId, userId });
    }
  }
  for (const row of rows) {
    if (row.kind !== "baskets" || !row.body) continue;
    const b = row.body,
      basketId = row.id;
    const { title, defaultServings, start, end } = b;
    await tx
      .insert(schema.baskets)
      .values({ id: basketId, space, title, defaultServings, start, end });
    if (b.meals.length)
      await tx
        .insert(schema.meals)
        .values(b.meals.map((m, position) => ({ ...m, basketId, position })));
    if (b.manualItems?.length)
      await tx.insert(schema.manualItems).values(
        b.manualItems.map((name, position) => ({
          id: manualIds.get(basketId + name),
          basketId,
          name,
          position,
        })),
      );
    const order = b.shoppingOrder ?? [];
    const keys = new Set([...order, ...b.checked]);
    if (keys.size)
      await tx.insert(schema.shoppingStates).values(
        [...keys].map((key) => ({
          basketId,
          key,
          position: order.includes(key) ? order.indexOf(key) : null,
          checkedPosition: b.checked.includes(key)
            ? b.checked.indexOf(key)
            : null,
        })),
      );
  }
  return {
    space,
    revision,
    lines,
    ingredients: catalog.length,
    records: rows.length,
  };
}

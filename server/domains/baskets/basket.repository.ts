import { sql, and, desc, eq } from "drizzle-orm";
import type { Db } from "../../database/client.ts";
import {
  baskets,
  meals,
  shopping,
  shoppingKinds,
  history,
  basketView,
  changes,
} from "../../database/schema/index.ts";
import type { Basket } from "../../../shared/model.ts";
import { required } from "../../errors.ts";
import { clean } from "../../../shared/text.ts";

export async function listBaskets(db: Db, book: string, id?: string) {
  const results = await db
    .select({ id: basketView.id, data: basketView.data })
    .from(basketView)
    .innerJoin(
      changes,
      and(eq(changes.id, basketView.id), eq(changes.book, basketView.book)),
    )
    .where(
      and(
        eq(basketView.book, book),
        eq(changes.deleted, false),
        id ? eq(basketView.id, id) : undefined,
      ),
    )
    .orderBy(desc(changes.created));
  return results.map((r) => ({ ...r.data, id: r.id }));
}
export async function getBasket(
  db: Db,
  book: string,
  id: string,
): Promise<Basket> {
  return required(await listBaskets(db, book, id));
}
export async function latestBasketId(db: Db, book: string) {
  const [row] = await db
    .select({ id: changes.id })
    .from(changes)
    .where(
      and(
        eq(changes.book, book),
        eq(changes.kind, "baskets"),
        eq(changes.deleted, false),
      ),
    )
    .orderBy(desc(changes.created))
    .limit(1);
  return row?.id;
}
export async function suggestions(db: Db, book: string) {
  const rows = await db
    .select({ name: history.name })
    .from(history)
    .where(eq(history.book, book))
    .orderBy(desc(history.lastUsedAt), desc(history.usageCount), history.name)
    .limit(500);
  return rows.map((i) => i.name);
}
export async function remember(db: Db, book: string, name: string) {
  await db
    .insert(history)
    .values({
      book,
      key: clean(name),
      name,
      lastUsedAt: sql`clock_timestamp()`,
    })
    .onConflictDoUpdate({
      target: [history.book, history.key],
      set: {
        name,
        usageCount: sql`${history.usageCount}+1`,
        lastUsedAt: sql`clock_timestamp()`,
      },
    });
}

export async function insertBasket(
  db: Db,
  book: string,
  basket: Basket,
  createdBy: string,
) {
  await db.insert(baskets).values({
    createdBy,
    book,
    id: basket.id,
    title: basket.title,
    servings: basket.defaultServings,
    starts: basket.start,
    ends: basket.end,
  });
  await insertMeals(db, book, basket);
  await insertShopping(db, basket);
}

export async function deleteBasket(db: Db, book: string, id: string) {
  required(
    await db
      .delete(baskets)
      .where(and(eq(baskets.book, book), eq(baskets.id, id)))
      .returning({ id: baskets.id }),
  );
}

export async function basketsUsingRecipe(
  db: Db,
  book: string,
  recipeId: string,
) {
  const rows = await db
    .select({ id: meals.basket })
    .from(meals)
    .where(and(eq(meals.book, book), eq(meals.recipe, recipeId)));
  return rows.map((row) => row.id);
}

export async function clearChecks(db: Db, basket: string) {
  await db
    .delete(shopping)
    .where(and(eq(shopping.basket, basket), eq(shopping.kind, "checked")));
}

export async function replaceMeals(db: Db, book: string, basket: Basket) {
  await db
    .delete(meals)
    .where(and(eq(meals.book, book), eq(meals.basket, basket.id)));
  await insertMeals(db, book, basket);
}

async function insertMeals(db: Db, book: string, basket: Basket) {
  if (!basket.meals.length) return;
  await db.insert(meals).values(
    basket.meals.map((meal, position) => ({
      book,
      basket: basket.id,
      id: meal.id,
      recipe: meal.recipeId,
      portions: meal.count,
      day: meal.date,
      slot: meal.slot,
      position,
    })),
  );
}

export async function replaceShopping(db: Db, basket: Basket) {
  await db.delete(shopping).where(eq(shopping.basket, basket.id));
  await insertShopping(db, basket);
}

async function insertShopping(db: Db, basket: Basket) {
  const items = shoppingKinds.flatMap((kind) =>
    (basket[kind] ?? []).map((value, position) => ({
      basket: basket.id,
      kind,
      position,
      value,
    })),
  );
  if (items.length) await db.insert(shopping).values(items);
}

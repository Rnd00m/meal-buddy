import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "../../database/client.ts";
import { ingredients, lines } from "../../database/schema/index.ts";
import { ingredientKey } from "../../../shared/ingredients.ts";
import type { Recipe } from "../../../shared/model.ts";
import { ensure, required } from "../../errors.ts";
import { v7 } from "../../ids.ts";

export async function ingredientNames(db: Db, book: string) {
  const rows = await db
    .select({ name: ingredients.name })
    .from(ingredients)
    .where(eq(ingredients.book, book));
  return rows.map((i) => i.name);
}
export async function insertIngredientLines(
  db: Db,
  book: string,
  recipe: string,
  items: Recipe["ingredients"],
  allocate: (key: string) => Promise<string> = async () => v7(),
) {
  if (!items.length) return;
  const names = new Map<string, string>();
  const entries = items.map(({ name, qty, unit }, position) => {
    const key = ingredientKey(name);
    ensure(key, "Ingrédient invalide.", 422);
    if (!names.has(key)) names.set(key, name);
    return { key, name, qty, unit, position };
  });
  const keys = [...names.keys()];
  const find = () =>
    db
      .select({ key: ingredients.key, id: ingredients.id })
      .from(ingredients)
      .where(and(eq(ingredients.book, book), inArray(ingredients.key, keys)));
  const ids = new Map((await find()).map((i) => [i.key, i.id]));
  const missing = [];
  for (const [key, name] of names) {
    if (!ids.has(key))
      missing.push({ book, key, name, id: await allocate(key) });
  }
  if (missing.length) {
    await db
      .insert(ingredients)
      .values(missing)
      .onConflictDoNothing({ target: [ingredients.book, ingredients.key] });
    for (const row of await find()) ids.set(row.key, row.id);
  }
  await db.insert(lines).values(
    entries.map(({ key, ...line }) => {
      const ingredient = ids.get(key);
      ensure(ingredient);
      return { book, recipe, ingredient, ...line };
    }),
  );
}

export async function findIngredientId(db: Db, book: string, key: string) {
  const row = required(
    await db
      .select({ id: ingredients.id })
      .from(ingredients)
      .where(and(eq(ingredients.book, book), eq(ingredients.key, key))),
  );
  return row.id;
}

import { readBook } from "../server/database/read.ts";
import { changeTag } from "../server/tags.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { database } from "./database.ts";
import {
  ingredientCatalog,
  findIngredients,
  recipeIdsForIngredient,
} from "../shared/catalog.ts";
import { projectSpace } from "../server/database/project.ts";
import * as schema from "../server/database/schema.ts";
import { examples } from "../server/seed.ts";
import { lockedBook } from "../server/database/records.ts";
import { changeBasket } from "../server/baskets.ts";
import { changeRecipe } from "../server/recipes.ts";
const ingredient = (name: string) => ({ name, unit: "", qty: 1 });
test("Catalogue : variantes, recherche inverse et ingrédients distincts", () => {
  const catalog = ingredientCatalog([
    {
      id: "a",
      ingredients: [
        "tomates",
        "poireaux",
        "choux",
        "œufs",
        "pâte",
        "pâtes",
        "pâté",
        "radis",
      ].map(ingredient),
    },
    {
      id: "b",
      ingredients: ["tomate", "poireau", "chou", "oeuf", "radis"].map(
        ingredient,
      ),
    },
  ]);
  assert.equal(catalog.length, 8);
  for (const q of [
    "tomate",
    "tomates",
    "poireau",
    "poireaux",
    "choux",
    "oeufs",
    "œuf",
    "radis",
  ]) {
    assert.deepEqual([...recipeIdsForIngredient(catalog, q)], ["a", "b"]);
    assert.equal(findIngredients(catalog, q).length, 1);
  }
});
test("Reprise Drizzle réexécutable, catalogues isolés et libellés conservés", async (t) => {
  const { db, client, admin, register } = await database();
  t.after(() => db.close());
  const target = drizzle(db);
  await migrate(target, { migrationsFolder: "migrations" });
  const other = await register("other@example.org", "B");
  for (const space of [admin, other]) {
    const user = client(space);
    for (const name of ["tomate", "tomates"])
      await user.write("save", {
        recipe: { ...examples[0], image: "", ingredients: [ingredient(name)] },
      });
    const id = (await user.read()).recipes[0].id;
    await user.write("favorite", { id });
    const { basketId: basket } = await user.write("meal", {
      recipeId: id,
      title: "Menu",
      count: 2,
    });
    await user.write("manualItem", { basket, name: "Café", add: true });
    const project = () => target.transaction((tx) => projectSpace(tx, space));
    const first = await project();
    assert.equal(first.ingredients, 1);
    assert.equal(first.lines, 2);
    assert.deepEqual(await project(), first);
  }
  const lines = await target.select().from(schema.lines);
  assert.equal(new Set(lines.map((l) => l.ingredientId)).size, 2);
  assert.equal(new Set(lines.map((l) => l.name)).size, 2);
  assert.equal((await target.select().from(schema.favorites)).length, 2);
  assert.equal((await target.select().from(schema.manualItems)).length, 2);
  await assert.rejects(
    target.transaction((tx) => lockedBook(tx, admin, other)),
    /Espace modifié/,
  );
  const user = client(admin);
  const basket = (await user.read()).baskets[0].id;
  const change = (action: string, args: Record<string, unknown>) =>
    target.transaction(async (tx) => {
      const book = await lockedBook(tx, admin, admin);
      const result = await changeRecipe(book, action, args);
      await book.publish();
      return result.id;
    });
  const id = await change("save", {
    recipe: {
      ...examples[0],
      image: "",
      ingredients: [ingredient("Tomates"), ingredient("Œufs")],
    },
  });
  await target.transaction(async (tx) => {
    const book = await lockedBook(tx, admin, admin);
    await changeBasket(book, "meal", { basket, recipeId: id, count: 2 });
    await changeBasket(book, "manualItem", { basket, add: true, name: "Pain" });
    await book.publish();
  });
  assert.equal((await user.read()).baskets[0].meals.length, 2);
  assert.equal((await target.select().from(schema.ingredients)).length, 3);
  await change("favorite", { id });
  const snapshot = await readBook(target, admin, null, 0);
  const saved = snapshot.changes.find((row) => row.id === id);
  assert.ok(
    saved?.kind === "recipes" && saved.body?.isFavorite && !saved.body.fans,
  );
  await target.transaction(async (tx) => {
    const book = await lockedBook(tx, admin, admin);
    const tag = await changeTag(book, "saveTag", {
      name: "Rapide",
      color: "#123456",
    });
    await changeTag(book, "patchRecipeTags", {
      id,
      added: [tag.id],
      removed: [],
    });
    await changeTag(book, "deleteTag", { id: tag.id });
    await book.publish();
  });
  const delta = await readBook(target, admin, admin, snapshot.revision);
  assert.equal(delta.changes.length, 2);
  await change("deleteRecipe", { id });
  assert.equal((await user.read()).baskets[0].meals.length, 1);
  assert.equal((await target.select().from(schema.lines)).length, 4);
  const history = await target.select().from(schema.ingredients);
  const suggestions = findIngredients(
    ingredientCatalog(
      [],
      history.filter((i) => i.space === admin).map((i) => i.name),
    ),
    "oeuf",
  );
  assert.deepEqual(
    suggestions.map((i) => [i.name, i.recipeIds]),
    [["Œufs", []]],
  );
});

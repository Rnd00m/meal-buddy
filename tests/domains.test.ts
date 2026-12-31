import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { is, getTableColumns, getTableName } from "drizzle-orm";
import { PgTable, PgView, getViewConfig } from "drizzle-orm/pg-core";
import { prepare, selectNext } from "../scripts/migration/v1-to-v2/import.ts";
import { v7 } from "../server/ids.ts";
import * as schema from "../server/database/schema/index.ts";
import { personal } from "../server/domains/families/family.repository.ts";
import { current } from "../server/domains/sync/actor.ts";
import { withIdempotency } from "../server/domains/sync/idempotency.ts";
import {
  createRecipe,
  updateRecipe,
  deleteRecipe,
  toggleFavorite,
  updateRecipeTags,
} from "../server/domains/recipes/recipe.service.ts";
import {
  createTag,
  deleteTag,
  updateTag,
  reorderTags,
} from "../server/domains/tags/tag.service.ts";
import {
  addMealToLatestBasket,
  updateMeal,
} from "../server/domains/baskets/meal.service.ts";
import {
  addShoppingItem,
  renameShoppingItem,
  setItemChecked,
} from "../server/domains/baskets/shopping.service.ts";
import { snapshot } from "../server/domains/sync/snapshot.ts";
import {
  getBasket,
  suggestions,
} from "../server/domains/baskets/basket.repository.ts";
import { getRecipe } from "../server/domains/recipes/recipe.repository.ts";
import { listTags } from "../server/domains/tags/tag.repository.ts";
import {
  recipesForIngredient,
  searchIngredients,
} from "../server/domains/ingredients/ingredient.service.ts";
import { examples } from "../server/seed.ts";

const { users, identities, ingredients, lines } = schema;

test("Drizzle conserve les libellés, isole les carnets et synchronise paniers, recettes et tags", async (t) => {
  const pg = new PGlite();
  t.after(() => pg.close());
  const db = drizzle(pg);
  await db.transaction(prepare);
  await t.test(
    "Toutes les tables et vues de la reprise correspondent au schéma Drizzle",
    async () => {
      const expected: string[] = [];
      for (const relation of Object.values(schema)) {
        if (is(relation, PgTable)) {
          for (const column of Object.values(getTableColumns(relation)))
            expected.push(getTableName(relation) + "." + column.name);
        } else if (is(relation, PgView)) {
          const { name, selectedFields } = getViewConfig(relation);
          for (const field of Object.keys(selectedFields))
            expected.push(name + "." + field);
        }
      }
      const { rows } = await pg.query<{ field: string }>(
        "select table_name||'.'||column_name as field from information_schema.columns where table_schema='meal_buddy_next'",
      );
      assert.deepEqual(rows.map((row) => row.field).sort(), expected.sort());
    },
  );
  await db.transaction(async (tx) => {
    await selectNext(tx);
    const subjects = [v7(), v7()];
    const recipe = {
      ...examples[0],
      image: "",
      ingredients: ["chou", "choux"].map((name) => ({
        name,
        qty: 1,
        unit: "",
      })),
    };
    for (const subject of subjects) {
      await tx
        .insert(users)
        .values({ id: subject, name: "User", email: subject, confirmed: true });
      await tx
        .insert(identities)
        .values({ provider: "supabase", subject, user: subject });
      await personal(tx, subject, true);
      const actor = await current(tx, subject);
      await createRecipe(tx, actor, recipe);
    }
    const [a, b] = await Promise.all(subjects.map((s) => current(tx, s)));
    const rows = await tx.select().from(lines);
    assert.equal((await tx.select().from(ingredients)).length, 2);
    assert.equal(new Set(rows.map((r) => r.ingredient)).size, 2);
    assert.deepEqual(
      new Set(rows.map((r) => r.name)),
      new Set(["chou", "choux"]),
    );
    const [entry] = await searchIngredients(tx, a, "choux");
    assert.equal(entry.recipeIds.length, 1);
    const id = entry.recipeIds[0];
    assert.deepEqual(
      (await recipesForIngredient(tx, a, "chou")).map((r) => r.id),
      [id],
    );
    await assert.rejects(getRecipe(tx, b, id));
    await assert.rejects(current(tx, subjects[1], a.space));
    const token = v7();
    const toggle = () =>
      withIdempotency(tx, a, "favorite", { id }, token, () =>
        toggleFavorite(tx, a, id),
      );
    const first = await toggle();
    assert.deepEqual(await toggle(), first);
    assert.equal((await getRecipe(tx, a, id)).isFavorite, true);
    await assert.rejects(
      withIdempotency(tx, a, "deleteRecipe", { id }, token, () =>
        deleteRecipe(tx, a, id),
      ),
      /Conflit/,
    );
    await assert.rejects(updateRecipe(tx, b, id, recipe));
    await assert.rejects(deleteRecipe(tx, b, id));
    const tag = await createTag(tx, a, { name: "Rapide", color: "#bababa" });
    await reorderTags(tx, a, [tag.id]);
    await updateTag(tx, a, { id: tag.id, name: "Express", color: "#777777" });
    assert.equal((await listTags(tx, a.space))[0].position, 1);
    await updateRecipeTags(tx, a, id, [tag.id], []);
    assert.deepEqual((await getRecipe(tx, a, id)).tagIds, [tag.id]);
    await deleteTag(tx, a, tag.id);
    assert.deepEqual(await listTags(tx, a.space), []);
    assert.deepEqual((await getRecipe(tx, a, id)).tagIds, []);
    const { basketId: basket } = await addMealToLatestBasket(tx, a, {
      title: "Courses",
      recipeId: id,
      count: 2,
    });
    const [meal] = (await getBasket(tx, a.space, basket)).meals;
    await updateMeal(tx, a, { basket, id: meal.id, recipeId: id, count: 4 });
    await setItemChecked(tx, a, { basket, key: "chou", checked: true });
    await addShoppingItem(tx, a, basket, "Café");
    await renameShoppingItem(tx, a, basket, "Café", "Café moulu");
    const updated = await getBasket(tx, a.space, basket);
    assert.equal(updated.meals[0].count, 4);
    assert.equal(updated.meals[0].id, meal.id);
    assert.deepEqual(updated.checked, ["chou"]);
    await updateRecipe(tx, a, id, {
      ...recipe,
      title: "Chou farci",
      descriptionHtml: "<strong>Bon</strong><script>bad()</script>",
    });
    const saved = await getRecipe(tx, a, id);
    assert.equal(saved.title, "Chou farci");
    assert.equal(saved.descriptionHtml, "<strong>Bon</strong>");
    assert.equal(saved.isFavorite, true);
    assert.deepEqual((await getBasket(tx, a.space, basket)).checked, []);
    assert.deepEqual(await suggestions(tx, a.space), ["Café moulu", "Café"]);
    assert.deepEqual((await getBasket(tx, a.space, basket)).manualItems, [
      "Café moulu",
    ]);
    const before = await current(tx, subjects[0]);
    await deleteRecipe(tx, a, id);
    const delta = await snapshot(
      tx,
      await current(tx, subjects[0]),
      a.space,
      before.revision,
    );
    assert.equal(delta.changes.length, 2);
    assert.equal(delta.changes.find((c) => c.id === id)?.body, null);
    assert.deepEqual((await getBasket(tx, a.space, basket)).meals, []);
    assert.equal((await tx.select().from(lines)).length, 2);
  });
});

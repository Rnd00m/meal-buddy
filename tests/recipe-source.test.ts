import test from "node:test";
import assert from "node:assert/strict";
import { database } from "./fixture.ts";
import { v7 } from "../server/ids.ts";
import { getCurrentActor } from "../server/domains/authorization/actor.ts";
import { createAccount } from "../server/domains/accounts/account.repository.ts";
import {
  createRecipe,
  updateRecipe,
} from "../server/domains/recipes/recipe.service.ts";
import { getRecipe } from "../server/domains/recipes/recipe.repository.ts";
import {
  createShare,
  sharedRecipe,
} from "../server/domains/shares/share.service.ts";
import { examples } from "../server/seed.ts";
import { createRecipeSchema } from "../shared/schemas/recipe.schema.ts";
import { RecipeSource } from "../shared/enums/recipe-source.enum.ts";
import { normalizeSourceUrl } from "../shared/source-url.ts";

test("Origine, créateur et unicité par carnet", async (t) => {
  const { db } = await database(t);
  const accounts = await Promise.all(
    ["a", "b"].map(async (name) => {
      const subject = v7();
      await db.transaction((tx) =>
        createAccount(tx, { subject, name, email: name + "@example.org" }),
      );
      return getCurrentActor(db, subject);
    }),
  );
  const [a, b] = accounts;
  const input = {
    ...examples[0],
    image: "",
    sourceUrl: "https://www.jow.fr/recipes/tarte/?from=profile#hero",
    createdBy: b.person,
  };
  const { recipe } = createRecipeSchema.parse({ recipe: input });
  assert.ok(!("createdBy" in recipe));
  const { id } = await db.transaction((tx) => createRecipe(tx, a, recipe));
  const url = "https://jow.fr/recipes/tarte";
  const card = await getRecipe(db, a, id);
  assert.equal(card.createdBy, a.person);
  assert.equal(card.sourceUrl, url);
  assert.equal(card.sourceType, RecipeSource.URL);
  assert.ok(card.createdAt && card.updatedAt);
  await assert.rejects(
    db.transaction((tx) => createRecipe(tx, a, { ...recipe, sourceUrl: url })),
    /déjà été importée/,
  );
  await db.transaction((tx) => createRecipe(tx, b, recipe));
  await assert.rejects(getRecipe(db, b, id));
  await db.transaction((tx) =>
    updateRecipe(tx, a, id, {
      ...recipe,
      title: "Autre titre",
      sourceUrl: "https://example.org/",
    }),
  );
  const changed = await getRecipe(db, a, id);
  assert.equal(changed.sourceUrl, url);
  assert.equal(changed.createdBy, a.person);
  const { token } = await createShare(db, a, id);
  const publicData = await sharedRecipe(db, token);
  for (const key of [
    "sourceUrl",
    "createdBy",
    "createdAt",
    "sourceType",
    "tagIds",
  ])
    assert.ok(!(key in publicData));
  for (const sourceType of [RecipeSource.OCR, RecipeSource.MANUAL]) {
    const created = await db.transaction((tx) =>
      createRecipe(tx, a, { ...recipe, sourceUrl: undefined, sourceType }),
    );
    assert.equal((await getRecipe(db, a, created.id)).sourceType, sourceType);
  }
  assert.equal(
    normalizeSourceUrl(
      "https://example.org/page?utm_source=a&id=2&token=secret",
    ),
    "https://example.org/page?id=2",
  );
  for (const sourceUrl of [
    "file:///tmp",
    "https://user:pass@example.org/",
    "javascript:alert(1)",
    "bad",
  ]) {
    assert.equal(
      createRecipeSchema.safeParse({ recipe: { ...recipe, sourceUrl } })
        .success,
      false,
    );
  }
});

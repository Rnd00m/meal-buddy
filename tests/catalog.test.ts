import test from "node:test";
import assert from "node:assert/strict";
import {
  ingredientCatalog,
  findIngredients,
  recipeIdsForIngredient,
} from "../shared/catalog.ts";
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

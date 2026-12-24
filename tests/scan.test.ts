import { test } from "node:test";
import assert from "node:assert/strict";
import { parseScan } from "../src/services/scanText.ts";

test("French cookbook pages share the URL ingredient parser", () => {
  const { recipe } = parseScan([
    {
      region: "auto",
      text: "Gâteau au chocolat\nPour 4 personnes\nPréparation : 15 min • Cuisson : 1 h 20\nIngrédients\n• 1 sachet de levure\n• ½ litre de lait\n250 g de farine",
    },
    {
      region: "auto",
      text: "Préparation\n1. Mélanger la farine\navec le lait.\n2. Enfourner.",
    },
  ]);
  assert.equal(recipe.servings, 4);
  assert.equal(recipe.minutes, 95);
  assert.equal(recipe.category, "Dessert");
  assert.equal(recipe.steps, "Mélanger la farine avec le lait.\n\nEnfourner.");
  assert.equal(recipe.image, "");
  assert.deepEqual(recipe.ingredients[0], {
    name: "levure",
    qty: 1,
    unit: "sachet",
  });
  assert.equal(recipe.ingredients[1].qty, 0.5);
});
test("Explicit columns work without headings", () => {
  const { recipe, warning } = parseScan([
    { region: "ingredients", text: "2 oeufs\n1,5 kg de pommes" },
    { region: "steps", text: "Couper les pommes." },
  ]);
  assert.equal(recipe.ingredients[1].qty, 1.5);
  assert.equal(recipe.steps, "Couper les pommes.");
  assert.match(warning, /1 part/);
  assert.throws(
    () => parseScan([{ region: "auto", text: "illisible" }]),
    /détectée/,
  );
});

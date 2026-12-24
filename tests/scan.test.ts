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

test("Wrapped ingredients stay together and the next recipe is excluded", () => {
  const { recipe, warning } = parseScan([
    {
      region: "auto",
      text: [
        "Soupe aux légumes",
        "Pour 2 personnes",
        "Prêt en 10 minutes",
        "200 g de légumes et",
        "  de haricots verts",
        "Ye petit oignon",
        "  émincé",
        "Pour la sauce",
        "1 c.às. de jus de citron",
        "2 c. à s. d’huile",
        "Faites cuire les légumes",
        "puis mélangez.",
        "Dans un bol, fouettez la sauce.",
        "Autre recette",
        "Prêt en 20 minutes",
        "Ajoutez le riz.",
      ].join("\n"),
    },
  ]);
  assert.equal(recipe.minutes, 10);
  assert.equal(recipe.servings, 2);
  assert.equal(recipe.ingredients.length, 4);
  assert.equal(recipe.ingredients[0].name, "légumes et de haricots verts");
  assert.equal(recipe.ingredients[1].qty, 0.5);
  assert.match(warning, /Fraction/);
  assert.equal(recipe.ingredients[2].unit, "c. à soupe");
  assert.equal(
    recipe.steps,
    "Faites cuire les légumes puis mélangez.\n\nDans un bol, fouettez la sauce.",
  );
});
test("Overlapping scans continue the same list and preparation", () => {
  const { recipe } = parseScan([
    {
      region: "auto",
      text: "Pain maison\nIngrédients\n250 g de farine\n1 sachet de levure",
    },
    {
      region: "auto",
      text: "1 sachet de levure\n5 g de sel\nPréparation\nPétrir pendant",
    },
    { region: "auto", text: "Pétrir pendant\n10 minutes.\nCuire." },
  ]);
  assert.equal(recipe.ingredients.length, 3);
  assert.equal(recipe.steps, "Pétrir pendant 10 minutes.\n\nCuire.");
});

test("Repair broken French elisions after rejoining lines", () => {
  const { recipe } = parseScan([
    { region: "steps", text: "Cuire JUSQU €\nce que le mélange épaississe." },
  ]);
  assert.equal(recipe.steps, "Cuire jusqu’à ce que le mélange épaississe.");
});

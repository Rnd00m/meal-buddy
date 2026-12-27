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
test("Parallel lists are read down each column before unnumbered steps", () => {
  const { recipe } = parseScan([
    {
      region: "auto",
      text: `Ballotine de volaille sur crackers
Pour 12 pièces
Crackers Ballotine de volaille
-12g de parmesan -120g de dinde
-12g de moutarde à l'ancienne -Sel, poivre, thym
-50g de farine de blé
-30g de beurre -Confit d'oignons
Commencer par réaliser les crackers
Préparer la pâte
Placer au congélateur 15 minutes .Puis, découper.
Pour le montage, placer une rondelle
et terminer avec le confit.`,
    },
  ]);
  assert.equal(recipe.servings, 12);
  assert.deepEqual(
    recipe.ingredients.map((i) => [i.qty, i.name]),
    [
      [12, "parmesan"],
      [12, "moutarde à l'ancienne"],
      [50, "farine de blé"],
      [30, "beurre"],
      [120, "dinde"],
      [null, "sel, poivre, thym"],
      [null, "confit d'oignons"],
    ],
  );
  assert.equal(recipe.steps.split("\n\n").length, 4);
  assert.match(recipe.steps, /rondelle et terminer/);
});
test("Kitchen sheet with units before or after quantities", () => {
  const { recipe } = parseScan([
    {
      region: "auto",
      text: "Crêpes\n6 couverts\nIngrédients Unité Quantité\nFarine g 250\nLait : 0,5 l\nBeurre 20 g\nProgression\nMélanger.",
    },
  ]);
  assert.equal(recipe.servings, 6);
  assert.deepEqual(
    recipe.ingredients.map((i) => i.qty),
    [250, 0.5, 20],
  );
  assert.equal(recipe.steps, "Mélanger.");
});
test("Bullets can introduce instructions after ingredient groups", () => {
  const { recipe } = parseScan([
    {
      region: "auto",
      text: "Tarte\nIngrédients\nPour la pâte\n- 150 g de farine\nPour la garniture\n- 2 pommes\n- Mélanger la pâte\n- Cuire au four",
    },
  ]);
  assert.equal(recipe.ingredients.length, 2);
  assert.equal(recipe.steps, "Mélanger la pâte\n\nCuire au four");
});

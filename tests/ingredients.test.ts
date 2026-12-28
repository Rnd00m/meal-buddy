import { test } from "node:test";
import assert from "node:assert/strict";
import { ingredient } from "../shared/ingredient.ts";
import { ingredientNames, suggestUnits } from "../shared/ingredients.ts";
import { shopping, type Card } from "../shared/model.ts";

function menu(...lines: string[]) {
  const recipes: Card[] = lines.map((line, index) => ({
    id: String(index),
    title: line,
    category: "Plat",
    minutes: 10,
    servings: 2,
    image: "",
    steps: "",
    fans: [],
    ingredients: [ingredient(line)],
  }));
  const basket = {
    id: "b",
    title: "Menu",
    meals: recipes.map(({ id }) => ({ id, recipeId: id, count: 2 })),
    checked: [] as string[],
  };
  return { basket, recipes };
}

test("Les recettes partagent les tomates, mais pas les poids et les pièces", () => {
  const { basket, recipes } = menu(
    "200g de tomates",
    "300 grammes de Tomate",
    "3 tomates",
  );
  assert.deepEqual(ingredientNames(recipes), ["tomates"]);
  assert.deepEqual(
    shopping(basket, recipes).map((i) => i.text),
    ["500 g tomates", "3 tomates"],
  );
  basket.meals[0].count = 4;
  assert.deepEqual(
    shopping(basket, recipes).map((i) => i.text),
    ["700 g tomates", "3 tomates"],
  );
  assert.equal(recipes[0].ingredients[0].qty, 200);
});

test("Les variantes d’unité compatibles se cumulent, les variétés restent distinctes", () => {
  const { basket, recipes } = menu(
    "0,2 kilogramme de tomates",
    "300 gr de tomates",
    "1 pièce de tomate",
    "2 tomates",
    "200 g de tomates cerises",
    "tomates",
    "1 litre de lait",
    "25 cl de lait",
    "10 g de lait",
    "2 œufs",
    "1 oeuf",
  );
  assert.deepEqual(
    shopping(basket, recipes).map((i) => i.text),
    [
      "500 g tomates",
      "3 tomates",
      "200 g tomates cerises",
      "Tomates",
      "1 250 ml lait",
      "10 g lait",
      "3 œufs",
    ],
  );
});

test("La liste accorde les pièces après cumul et capitalise seulement en tête", () => {
  const { basket, recipes } = menu(
    "1 œuf",
    "1 œuf",
    "1 pomme de terre",
    "2 poireau",
    "2 noix",
    "2 oignon rouge",
    "2 filet de poulet",
    "500 g de farine",
    "épices",
  );
  basket.meals[2].count = 4;
  const rows = shopping({ ...basket, manualItems: ["café moulu"] }, recipes);
  assert.deepEqual(
    rows.map((row) => row.text),
    [
      "2 œufs",
      "2 pommes de terre",
      "2 poireaux",
      "2 noix",
      "2 oignons rouges",
      "2 filets de poulet",
      "500 g farine",
      "Épices",
      "Café moulu",
    ],
  );
  assert.equal(rows.at(-1)?.key, "manual:café moulu");
  basket.meals[2].count = 2;
  assert.equal(shopping(basket, recipes)[1].text, "1 pomme de terre");
});

test("Une ligne déjà cochée conserve son identifiant après normalisation", () => {
  const { basket, recipes } = menu("300 g de tomates");
  const key = JSON.stringify(["tomates", "g", false]);
  basket.checked.push(key);
  assert.equal(shopping(basket, recipes)[0].key, key);
  assert.equal(
    shopping({ ...basket, checked: [], shoppingOrder: [key] }, recipes)[0].key,
    key,
  );
});

test("Des produits différents ne sont pas fusionnés par le pluriel ou les accents", () => {
  const { basket, recipes } = menu(
    "200 g de pâtes",
    "100 g de pâte",
    "50 g de pâté",
  );
  assert.equal(ingredientNames(recipes).length, 3);
  assert.equal(shopping(basket, recipes).length, 3);
});

test("Les conditionnements et les liaisons initiales ne polluent pas les suggestions", () => {
  const { basket, recipes } = menu(
    "1 sachet de Levure",
    "2 sachets levure",
    "100 g de la levure",
  );
  assert.deepEqual(ingredientNames(recipes), ["levure"]);
  assert.deepEqual(suggestUnits("SACH"), ["sachet"]);
  assert.deepEqual(suggestUnits("cuill"), ["c. à soupe", "c. à café"]);
  assert.deepEqual(suggestUnits("mes", ["Mesure", "mesure"]), ["mesure"]);
  const key = JSON.stringify(["sachet de levure", "", false]);
  basket.checked.push(key);
  const rows = shopping(basket, recipes);
  assert.deepEqual(
    rows.map((row) => row.text),
    ["3 sachets levure", "100 g levure"],
  );
  assert.equal(rows[0].key, key);
});

test("Les unités composées, noms propres et liaisons internes restent lisibles", () => {
  for (const [raw, unit, name] of [
    ["1 petite poignée de pignons de pin", "poignée", "pignons de pin"],
    ["1 botte d’asperges", "botte", "asperges"],
    ["1 cuillère à soupe bombée de Nutella", "c. à soupe", "Nutella"],
    ["1 filet d’huile d’olive", "filet", "huile d’olive"],
    ["1 filet de poulet", "", "filet de poulet"],
    ["1kg de Pommes de terre", "kg", "pommes de terre"],
    ["1 tranche de jambon de Bayonne", "tranche", "jambon de Bayonne"],
  ])
    assert.deepEqual(ingredient(raw), { qty: 1, unit, name });
});

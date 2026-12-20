import { test } from "node:test";
import assert from "node:assert/strict";
import { extract, importRecipe } from "../server/import.ts";
import { shopping } from "../shared/model.ts";
import { menuTitle } from "../src/menu.ts";
test("Import JSON-LD et mise à l’échelle", () => {
  const r = extract(
    '<script type="application/ld+json">' +
      JSON.stringify({
        "@graph": [
          {
            "@type": "Recipe",
            recipeIngredient: ["1/2 kg de farine", "100 g de farine", "Sel"],
            recipeYield: "4 portions",
            totalTime: "PT1H20M",
            recipeInstructions: [{ text: "Mélanger" }],
          },
        ],
      }) +
      "</script>",
  );
  assert.equal(r.steps, "Mélanger");
  assert.equal(r.minutes, 80);
  const items = shopping(
    {
      id: "b",
      start: "",
      end: "",
      title: "",
      checked: [],
      meals: [1, 2].map((count) => ({
        count,
        id: String(count),
        date: "",
        slot: "",
        recipeId: "r",
      })),
    },
    [{ ...r, id: "r", fans: [] }],
  );
  assert.deepEqual(
    items.map((i) => i.text),
    ["450 g farine", "Sel"],
  );
});
test("Import limité aux adresses publiques HTTPS", async () => {
  for (const url of [
    "https://127.0.0.1",
    "http://example.org",
    "https://169.254.169.254",
  ])
    await assert.rejects(importRecipe(url));
});

test("Numéro de semaine ISO au changement d'année", () => {
  assert.equal(menuTitle(new Date(2021, 0, 1)), "Menus de la semaine 53");
  assert.equal(menuTitle(new Date(2024, 11, 30)), "Menus de la semaine 1");
});

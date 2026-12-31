import { test } from "node:test";
import assert from "node:assert/strict";
import {
  extract,
  importRecipe,
} from "../server/domains/imports/import.service.ts";
import { formatDuration } from "../shared/durations.ts";
import { shopping } from "../shared/model.ts";
import { moveItem } from "../src/utils/moveItem.ts";
import { searchText } from "../shared/text.ts";
import { menuTitle } from "../src/features/planning/menu.ts";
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

test("Les déplacements gardent la liste source intacte", () => {
  const values = Object.freeze(["a", "b", "c"]);
  assert.deepEqual(moveItem(values, 0, 2), ["b", "c", "a"]);
  assert.deepEqual(moveItem(values, 2, 0), ["c", "a", "b"]);
  assert.deepEqual(moveItem(values, 1, -1), values);
  assert.deepEqual(moveItem(values, 1, 3), values);
});
test("Recherche sans accents, espaces superflus ou ligatures", () => {
  assert.equal(searchText("  ŒUFS   à la   crème "), "oeufs a la creme");
});

test("Les durées passent au format horaire dès 60 minutes", () => {
  assert.equal(formatDuration(0), "0 min");
  assert.equal(formatDuration(59), "59 min");
  assert.equal(formatDuration(60), "1 h");
  assert.equal(formatDuration(65), "1 h 05");
  assert.equal(formatDuration(90), "1 h 30");
  assert.equal(formatDuration(120), "2 h");
});

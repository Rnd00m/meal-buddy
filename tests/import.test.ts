import { test } from "node:test";
import assert from "node:assert/strict";
import { extract } from "../server/import.ts";
import { splitSteps, joinSteps } from "../shared/steps.ts";

function schema(recipeInstructions?: unknown) {
  return (
    '<script type="application/ld+json">' +
    JSON.stringify({
      mainEntity: {
        "@type": "Recipe",
        name: "Pain",
        recipeIngredient: ["200 g de farine"],
        recipeInstructions,
      },
    }) +
    "</script>"
  );
}

test("Sections, listes et entités HTML sans doublon de numérotation", () => {
  const html = schema([
    {
      "@type": "HowToSection",
      itemListElement: [
        { item: { text: "Étape 1 : Pétrir &amp; couvrir." } },
        { description: "Laisser lever." },
        { name: "Cuire." },
      ],
    },
  ]);
  assert.deepEqual(splitSteps(extract(html).steps), [
    "Pétrir & couvrir.",
    "Laisser lever.",
    "Cuire.",
  ]);
  assert.deepEqual(
    splitSteps(extract(schema("<ol><li>Pétrir</li><li>Cuire</li></ol>")).steps),
    ["Pétrir", "Cuire"],
  );
  assert.equal(extract(schema("Pétrir.")).steps, "Pétrir.");
  assert.equal(extract(schema()).steps, "");
  assert.throws(() => extract("<h1>Aucune recette</h1>"));
});

test("Jow : données de page sans JSON-LD et quantités par personne", () => {
  const recipe = {
    title: "Pain",
    coversCount: 4,
    preparationTime: 5,
    cookingTime: 20,
    constituents: [
      { name: "Farine", quantityPerCover: 0.05, unit: { name: "Kilogramme" } },
    ],
    directions: [{ label: "Pétrir.\nConseil." }, { label: "Cuire." }],
  };
  const r = extract(
    '<script id="__NEXT_DATA__" type="application/json">' +
      JSON.stringify({ props: { pageProps: { recipe } } }) +
      "</script>",
  );
  assert.equal(r.minutes, 25);
  assert.deepEqual(r.ingredients, [{ name: "Farine", qty: 200, unit: "g" }]);
  assert.deepEqual(splitSteps(r.steps), ["Pétrir.\nConseil.", "Cuire."]);
});

for (const [site, block] of [
  [
    "Marmiton",
    '<div class="recipe-step"><div class="recipe-step__title">Étape 1</div><div class="paragraph"><p>Pétrir</p></div></div>',
  ],
  ["Jow", '<div id="step1"><p>Étape 1</p><p>Pétrir</p></div>'],
  ["750g", '<div class="recipe-steps-text"><div>Pétrir</div></div>'],
  [
    "CuisineAZ / Cuisine Actuelle",
    '<li class="preparation_step"><span>Étape 1</span><p>Pétrir</p></li>',
  ],
  [
    "Journal des Femmes",
    '<li class="bu_cuisine_recette_prepa"><div class="grid_last">Pétrir</div></li>',
  ],
  ["Ptitchef", '<ol class="rd-steps"><li>Pétrir</li></ol>'],
  ["Microdonnées", '<p itemprop="recipeInstructions">Pétrir</p>'],
  ["WordPress", '<div class="wprm-recipe-instruction-text">Pétrir</div>'],
])
  test(site + " : étapes HTML quand le JSON-LD est incomplet", () => {
    const result = extract(schema() + block + block.replace("Pétrir", "Cuire"));
    assert.deepEqual(splitSteps(result.steps), ["Pétrir", "Cuire"]);
  });

test("Les anciennes recettes et les retours à la ligne restent lisibles", () => {
  const saved = "Pétrir.\nLaisser lever.\n\nCuire.";
  assert.equal(joinSteps(splitSteps(saved)), saved);
  assert.equal(joinSteps([" ", " Cuire. "]), "Cuire.");
});

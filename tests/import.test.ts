import { test } from "node:test";
import assert from "node:assert/strict";
import {
  extract,
  importRecipe,
} from "../server/domains/imports/import.service.ts";
import { importPhoto } from "../server/domains/imports/photo.ts";
import { parseHeaders } from "../server/domains/imports/download.ts";
import { recipe as recipeSchema } from "../shared/model.ts";
import { splitSteps, joinSteps } from "../shared/steps.ts";

test("La limite de 16 Kio concerne uniquement les en-têtes HTTP", () => {
  const MAX_HEADER_BYTES = 16 * 1024;
  const head = "HTTP/2 200\r\nX-Test: ".padEnd(MAX_HEADER_BYTES, "x");
  assert.equal(parseHeaders(Buffer.from(head)), undefined);
  const body = "a".repeat(MAX_HEADER_BYTES + 1);
  const response = parseHeaders(Buffer.from(head + "\r\n\r\n" + body));
  assert.equal(response?.status, 200);
  assert.equal(response?.rest.toString(), body);
  for (const suffix of ["x", "x\r\n\r\n"]) {
    assert.throws(
      () => parseHeaders(Buffer.from(head + suffix)),
      /trop volumineux/,
    );
  }
});

test(
  "Import en ligne : extraire la recette et convertir sa couverture",
  { skip: !process.env.TEST_RECIPE_URL, timeout: 30000 },
  async () => {
    const recipe = recipeSchema.parse(
      await importRecipe(process.env.TEST_RECIPE_URL!),
    );
    assert(recipe.ingredients.length > 0);
    assert(splitSteps(recipe.steps).length > 0);
    const cover = await importPhoto(recipe.image);
    assert.equal(cover.toString("ascii", 8, 12), "WEBP");
  },
);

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

test("Une fiche complète avant les commentaires reste importable à la limite de lecture", () => {
  const html = schema([{ text: "Pétrir." }, { text: "Cuire." }]).replace(
    '"name":"Pain"',
    '"name":"Brioche","recipeYield":["2","2 brioches"]',
  );
  const result = extract(html + '<div id="comments"><p>Suite', undefined, true);
  assert.equal(result.servings, 2);
  assert.equal(result.title, "Brioche");
  assert.equal(result.ingredients.length, 1);
  assert.deepEqual(splitSteps(result.steps), ["Pétrir.", "Cuire."]);
  assert.throws(() => extract(html.slice(0, -12), undefined, true));
  assert.throws(() =>
    extract(
      schema() + '<p itemprop="recipeInstructions">Pétrir',
      undefined,
      true,
    ),
  );
});

test("Site inconnu : rubriques voisines, titres imbriqués et paragraphes", () => {
  const html = `<main><h1>Soupe</h1>
    <section><div><h2>Les ingrédients (pour 4 personnes)</h2></div>
    <p>2 poireaux<br>500 ml de bouillon</p></section>
    <section><header><h2>Marche à suivre</h2></header><p>Couper.</p><p>Cuire.</p></section>
    <aside><h3>Autres recettes</h3><ul><li>Salade</li></ul></aside></main>`;
  const result = extract(html);
  assert.equal(result.servings, 4);
  assert.deepEqual(
    result.ingredients.map((i) => i.qty),
    [2, 500],
  );
  assert.deepEqual(splitSteps(result.steps), ["Couper.", "Cuire."]);
  assert.throws(() => extract(html.replaceAll("section", "article")));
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
  assert.equal(r.prepMinutes, 5);
  assert.equal(r.cookMinutes, 20);
  assert.deepEqual(r.ingredients, [{ name: "farine", qty: 200, unit: "g" }]);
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

test("Hill Cottage : fiche produit, préparation en plusieurs listes et service", () => {
  const html = `
 <div class="product-description"></div>
 <div class="product-description">
   <h2>Rôti &amp; légumes</h2><p>Présentation du plat</p>
   <h3><span>Ingrédients :</span></h3>
   <ul><li><p>50 cl de bouillon<br/>(Note de dégustation)</p></li>
   <li>1/2 c. à soupe rase de paprika</li></ul>
   <h3>Étapes de préparation :</h3>
   <h4>1. Marinade</h4><ol><li><p>Mélanger.<br/>Réserver.</p></li></ol>
   <h4>2. Cuisson</h4><ol><li>Faire cuire.</li></ol>
   <h3>Service</h3><p>Dresser.</p>
   <h2>Accords</h2><ol><li>Boisson</li></ol>
 </div>`;
  const result = extract(html);
  assert.equal(result.title, "Rôti & légumes");
  assert.deepEqual(result.ingredients, [
    { qty: 50, unit: "cl", name: "bouillon" },
    { qty: 0.5, unit: "c. à soupe", name: "paprika" },
  ]);
  assert.deepEqual(splitSteps(result.steps), [
    "Mélanger.\nRéserver.",
    "Faire cuire.",
    "Dresser.",
  ]);
  assert.throws(
    () =>
      extract(
        html.replace(
          "<h3>Étapes",
          "</div><div class='product-description'><h3>Étapes",
        ),
      ),
    /introuvable/,
  );
});

test("Les durées JSON-LD priment sur un total incluant du repos", () => {
  const html = schema().replace(
    '"name":"Pain"',
    '"name":"Pain","prepTime":"PT20M","cookTime":"PT1H5M","totalTime":"PT3H"',
  );
  const r = extract(html);
  assert.deepEqual([r.prepMinutes, r.cookMinutes, r.minutes], [20, 65, 85]);
});

test("Microdonnées, heures françaises, cuisson nulle et durées manquantes", () => {
  const duration = (html: string) => {
    const r = extract(schema() + html);
    return [r.prepMinutes, r.cookMinutes, r.minutes];
  };
  assert.deepEqual(
    duration(
      '<time itemprop="prepTime">1 h 15 min</time><time itemprop="cookTime" datetime="PT0M"/>',
    ),
    [75, 0, 75],
  );
  assert.deepEqual(duration('<meta itemprop="totalTime" content="PT45M">'), [
    undefined,
    undefined,
    45,
  ]);
  assert.deepEqual(duration('<meta itemprop="cookTime" content="PT12M">'), [
    undefined,
    12,
    12,
  ]);
  assert.deepEqual(
    duration(
      '<meta itemprop="prepTime" content="PT5M"><meta itemprop="totalTime" content="PT30M">',
    ),
    [5, undefined, 30],
  );
});

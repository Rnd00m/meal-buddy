import { recipeDurations } from "../shared/durations.ts";
import { normalizeIngredient } from "../shared/ingredients.ts";
import { load, type CheerioAPI } from "cheerio/slim";
import type { Recipe } from "../shared/model.ts";
import { searchText } from "../shared/text.ts";
import { joinSteps } from "../shared/steps.ts";
import { ingredient } from "../shared/ingredient.ts";
import { MAX_IMPORT_URL_LENGTH } from "../shared/importLimits.ts";

const MAX_INSTRUCTION_DEPTH = 12;
const DEFAULT_SERVINGS = 2;
const GRAMS_PER_KILOGRAM = 1000;
const QUANTITY_PRECISION = 6;
const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR;
const SECONDS_PER_MINUTE = 60;
const SCRIPT_END = "</script>";

type Entry = Record<string, unknown>;
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : [x]);
const object = (x: unknown): Entry =>
  x && typeof x === "object" ? (x as Entry) : {};
const string = (x: unknown) => (typeof x === "string" ? x : "");
const clean = (s: string) => s.replace(/\s+/g, " ").trim();

function json(source: string) {
  try {
    return JSON.parse(source) as unknown;
  } catch {
    return null;
  }
}

function lines(value: unknown): string[] {
  let text = string(value);
  if (/[<&]/.test(text)) {
    const fragment = load(text);
    fragment("script,style").remove();
    fragment("br").replaceWith("\n");
    fragment("p,li,div").append("\n");
    text = fragment.root().text();
  }
  return text.split(/\r?\n/).map(clean).filter(Boolean);
}

function instructions(value: unknown, depth = 0): string[] {
  if (depth > MAX_INSTRUCTION_DEPTH) return [];
  return list(value).flatMap((item) => {
    if (typeof item === "string") return lines(item);
    const step = object(item);
    const children = step.itemListElement ?? step.item;
    if (children) return instructions(children, depth + 1);
    const content = step.text || step.description || step.label || step.name;
    const parts = lines(content);
    return parts.length ? [parts.join("\n")] : [];
  });
}

function structuredRecipe($: CheerioAPI) {
  let candidate: Entry = {};
  for (const script of $('script[type*="ld+json"]').toArray()) {
    const queue = list(json($(script).text()));
    for (const item of queue) {
      const row = object(item);
      for (const key of [
        "@graph",
        "mainEntity",
        "mainEntityOfPage",
        "itemListElement",
        "item",
      ]) {
        if (row[key]) for (const nested of list(row[key])) queue.push(nested);
      }
      if (
        !list(row["@type"]).some((type) =>
          /^(?:https?:\/\/schema\.org\/)?Recipe$/i.test(string(type)),
        )
      )
        continue;
      if (row.recipeIngredient && row.recipeInstructions) return row;
      if (!candidate.name || row.recipeIngredient) candidate = row;
    }
  }
  return candidate;
}

function readAll($: CheerioAPI, selector: string) {
  return $(selector)
    .toArray()
    .flatMap((element) => {
      const node = $(element);
      return lines(node.attr("content") ?? node.html());
    });
}

function pageSteps($: CheerioAPI) {
  for (const selector of [
    ".recipe-step .paragraph, .recipe-step > p, .recipe-step__text, .recipe-step-list__container > p", // Marmiton
    '[id^="step"] p + p', // Jow
    ".recipe-steps-text", // 750g
    ".preparation_step > p", // CuisineAZ and Cuisine Actuelle
    ".bu_cuisine_recette_prepa .grid_last", // Journal des Femmes
    ".rd-steps > li", // Ptitchef
    '[itemprop="recipeInstructions"]',
    ".wprm-recipe-instruction-text, .instructions-section__list-item",
  ]) {
    const steps = readAll($, selector);
    if (steps.length) return steps;
  }
  return [];
}

function pageIngredients($: CheerioAPI) {
  const marmiton = $(".card-recipe-ingredient__name").parent();
  if (marmiton.length)
    return marmiton.toArray().map((node) => ingredient(clean($(node).text())));
  const items = $(".ingredient_item:has(.ingredient_label)");
  if (items.length)
    return items.toArray().map((node) => {
      const quantity = $(node).find(".ingredient_qte").text();
      const name = $(node).find(".ingredient_label").text();
      return ingredient(clean(quantity + " " + name));
    });
  return readAll(
    $,
    '[itemprop="recipeIngredient"], [itemprop="ingredients"], .recipe-ingredients-item-label, .bu_cuisine_ingredients:first li, .ingredients-ul label, .wprm-recipe-ingredient',
  ).map(ingredient);
}

// Some publishers use an ordinary product or article description. Keep both
// sections in the same container so that unrelated lists never become steps.
function descriptionRecipe($: CheerioAPI) {
  for (const root of $(".product-description, article").toArray()) {
    const content = $(root);
    const headings = content.children("h2, h3");
    const findHeading = (pattern: RegExp) =>
      headings
        .filter((_, el) =>
          pattern.test(searchText($(el).text()).replace(/\s*:$/, "")),
        )
        .first();
    const ingredientsHeading = findHeading(/^ingredients$/);
    const preparation = findHeading(/^(?:etapes de )?preparation$/);
    if (!ingredientsHeading.length || !preparation.length) continue;
    const items = ingredientsHeading.nextUntil("h2,h3", "ul,ol").children("li");
    const ingredients = items.toArray().flatMap((item) => {
      // A tasting note may follow the ingredient after a line break.
      const name = lines($(item).html())
        .filter((line, index) => index === 0 || !line.startsWith("("))
        .join(" ");
      return name ? [ingredient(name)] : [];
    });
    const steps = preparation
      .nextUntil("h2,h3", "ol,ul")
      .children("li")
      .toArray()
      .map((item) => lines($(item).html()).join("\n"))
      .filter(Boolean);
    if (!ingredients.length || !steps.length) continue;
    const service = preparation.nextAll("h2,h3").first();
    if (/^service\s*:?$/.test(searchText(service.text()))) {
      for (const paragraph of service.nextUntil("h2,h3", "p").toArray())
        steps.push(lines($(paragraph).html()).join("\n"));
    }
    const title = clean(ingredientsHeading.prevAll("h1,h2").first().text());
    return { title, ingredients, steps };
  }
}

// Plain HTML recipes can use sibling headings or separate section wrappers.
// Pair adjacent sections only within the same article or parent container.
function headingRecipe($: CheerioAPI) {
  const headings = "h2,h3,h4,h5,h6";
  const sections = $(headings)
    .toArray()
    .flatMap((element) => {
      const heading = $(element);
      if (heading.closest("aside,nav,footer,header nav,form").length) return [];
      const text = searchText(heading.text()).replace(/\s*[:：]$/, "");
      const ingredients =
        /^(?:les )?ingredients?(?:\s*\(?pour\s+\d+[^)]*\)?)?$/.test(text);
      if (
        !ingredients &&
        !/^(?:la )?(?:preparation|etapes(?: de preparation)?|realisation|instructions?|directions|method|methode|deroule|marche a suivre)$/.test(
          text,
        )
      )
        return [];
      const anchor =
        heading.parent().is("div,header") &&
        !heading.siblings("p,ul,ol,div,section").length
          ? heading.parent()
          : heading;
      const parent = anchor.parent();
      const content = anchor.nextUntil(headings + ",footer,aside,nav");
      const lists = content
        .filter("ul,ol")
        .add(content.filter("div").children("ul,ol"));
      const items = lists.children("li");
      const nodes = items.length
        ? items
        : content.filter("p").add(content.filter("div").children("p"));
      const values = nodes
        .toArray()
        .flatMap((node) => {
          const parts = lines($(node).html());
          return items.length ? [parts.join(ingredients ? " " : "\n")] : parts;
        })
        .filter(Boolean);
      return [{ ingredients, parent, values, text }];
    });
  for (let i = 1; i < sections.length; i++) {
    const a = sections[i - 1],
      b = sections[i];
    if (!a.ingredients || b.ingredients || !a.values.length || !b.values.length)
      continue;
    if (
      a.parent[0] !== b.parent[0] &&
      !(a.parent.is("section,div") && a.parent.next()[0] === b.parent[0])
    )
      continue;
    return {
      title: "",
      ingredients: a.values.map(ingredient),
      steps: b.values,
      servings: a.text.match(/pour\s+(\d+)/)?.[1],
    };
  }
}

function jowIngredients(recipe: Entry, servings: number) {
  return list(recipe.constituents)
    .map(object)
    .filter((item) => item.name)
    .map((item) => {
      const unit = string(object(item.unit).name).toLowerCase();
      const qty = Number(item.quantityPerCover) * servings;
      return normalizeIngredient({
        name: string(item.name),
        qty: qty
          ? Number(
              (unit === "kilogramme" ? qty * GRAMS_PER_KILOGRAM : qty).toFixed(
                QUANTITY_PRECISION,
              ),
            )
          : null,
        unit: unit === "kilogramme" ? "g" : unit,
      });
    });
}

function minutes(value: unknown): number | undefined {
  const text = typeof value === "number" ? String(value) : clean(string(value));
  if (!text) return;
  const iso = text.match(
    /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i,
  );
  if (iso && iso.slice(1).some(Boolean))
    return (
      Number(iso[1] ?? 0) * MINUTES_PER_DAY +
      Number(iso[2] ?? 0) * MINUTES_PER_HOUR +
      Number(iso[3] ?? 0) +
      Math.ceil(Number(iso[4] ?? 0) / SECONDS_PER_MINUTE)
    );
  const french = text.match(
    /^(?:(\d+)\s*h(?:eures?)?\s*)?(?:(\d+)\s*(?:min(?:ute)?s?\.?)?)?$/i,
  );
  if (french)
    return Number(french[1] ?? 0) * MINUTES_PER_HOUR + Number(french[2] ?? 0);
}

function firstDuration(...values: unknown[]) {
  for (const value of values) {
    const duration = minutes(value);
    if (duration !== undefined) return duration;
  }
}

function property($: CheerioAPI, key: string) {
  const node = $('[itemprop="' + key + '"]').first();
  return node.attr("content") ?? node.attr("datetime") ?? node.text();
}

function firstImage(sources: unknown[], pageUrl?: URL) {
  for (const candidate of sources) {
    const src = string(
      object(candidate).url ?? object(candidate).contentUrl ?? candidate,
    ).trim();
    if (!src || !URL.canParse(src, pageUrl)) continue;
    const url = new URL(src, pageUrl);
    if (
      url.hostname === "www.marmiton.org" &&
      url.pathname.startsWith("/assets/images/default-recipe-picture_")
    )
      continue;
    if (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      url.href.length <= MAX_IMPORT_URL_LENGTH
    ) {
      return url.href;
    }
  }

  return "";
}

function extractDurations($: CheerioAPI, r: Entry, jow: Entry) {
  return recipeDurations(
    firstDuration(
      r.prepTime,
      property($, "prepTime"),
      jow.preparationTime,
      $(
        ".time__details__preparation .time__details__time, .wprm-recipe-prep_time",
      )
        .first()
        .text(),
    ),
    firstDuration(
      r.cookTime,
      property($, "cookTime"),
      jow.cookingTime,
      $(".time__details__cooking .time__details__time, .wprm-recipe-cook_time")
        .first()
        .text(),
    ),
    firstDuration(r.totalTime, property($, "totalTime"), jow.totalTime),
  );
}

function extractContent(
  $: CheerioAPI,
  r: Entry,
  jow: Entry,
  servings: number,
  truncated: boolean,
) {
  let ingredients = list(r.recipeIngredient ?? r.ingredients)
    .flatMap(lines)
    .map(ingredient);
  const structuredSteps = instructions(r.recipeInstructions ?? r.instructions);
  if (truncated) {
    if (!ingredients.length || !structuredSteps.length)
      throw Error("Fiche recette incomplète");
    return { ingredients, steps: structuredSteps };
  }
  if (!ingredients.length) ingredients = jowIngredients(jow, servings);
  if (!ingredients.length) ingredients = pageIngredients($);
  // Prefer the publisher's step boundaries. Some pages flatten the entire list.
  let steps = instructions(jow.directions);
  if (!steps.length) steps = structuredSteps;
  if (steps.length < 2) {
    const visible = pageSteps($);
    if (visible.length > steps.length) steps = visible;
  }

  if (ingredients.length && steps.length) return { ingredients, steps };

  const fallback = descriptionRecipe($) ?? headingRecipe($);
  if (fallback) {
    if (!ingredients.length) ingredients = fallback.ingredients;
    if (!steps.length) steps = fallback.steps;
  }
  if (!r["@type"] && (!steps.length || !ingredients.length))
    throw Error("Recette introuvable");
  return { ingredients, steps, fallback };
}

export function extract(
  html: string,
  pageUrl?: URL,
  truncated = false,
): Recipe {
  // Never import a partial HTML list when the download hit its size limit.
  if (truncated) {
    const end = html.toLowerCase().lastIndexOf(SCRIPT_END);
    if (end < 0) throw Error("Fiche recette incomplète");
    html = html.slice(0, end + SCRIPT_END.length);
  }
  const $ = load(html);
  const r = structuredRecipe($);
  const props = object(json($("#__NEXT_DATA__").text())).props;
  const page = object(object(props).pageProps);
  const jow = object(page.recipe);
  const yieldText = String(
    r.recipeYield ||
      jow.coversCount ||
      property($, "recipeYield") ||
      $(".recipe-ingredients__servings-input").attr("value") ||
      $(
        ".recipe_ingredients_number_people, .ingredient-variator-label, .servings-form .sf-val, .bu_cuisine_title_3--subtitle",
      )
        .first()
        .text(),
  ).match(/\d+/)?.[0];
  const { ingredients, steps, fallback } = extractContent(
    $,
    r,
    jow,
    Number(yieldText || DEFAULT_SERVINGS),
    truncated,
  );
  const fallbackYield =
    fallback && "servings" in fallback ? fallback.servings : undefined;
  const sources = [
    ...list(r.image),
    jow.imageUrl,
    $('meta[property="og:image"]').attr("content"),
  ];
  return {
    title: lines(
      r.name ??
        jow.title ??
        ($("h1, .productpage_title").first().text() || fallback?.title),
    ).join(" "),
    category: "Plat",
    image: firstImage(sources, pageUrl),
    servings: Number(yieldText ?? fallbackYield) || DEFAULT_SERVINGS,
    ...extractDurations($, r, jow),
    ingredients,
    steps: joinSteps(
      steps.map((step) =>
        step.replace(/^(?:[ée]tape\s+\d+\s*[:.)–-]?|\d+[.)]\s+)\s*/i, ""),
      ),
    ),
  };
}

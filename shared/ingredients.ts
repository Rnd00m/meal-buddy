import { clean, searchText } from "./text.ts";

const invariantWords = new Set([
  "ananas",
  "anis",
  "cassis",
  "couscous",
  "frais",
  "maïs",
  "pâtes",
  "pois",
  "radis",
  "brebis",
  "houmous",
  "salsifis",
]);

// Keep qualifiers and accents: tomato varieties and pâte/pâté are distinct.
export function ingredientKey(name: string) {
  return clean(name)
    .replace(/^(?:de |des |du |d['’]\s*)/, "")
    .replaceAll("’", "'")
    .replaceAll("œ", "oe")
    .replace(/\p{L}+/gu, (word) => {
      if (invariantWords.has(word)) return word;
      if (word === "choux") return "chou";
      if (word === "aulx") return "ail";
      if (word.endsWith("eaux")) return word.slice(0, -1);
      return word.length >= 4 && word.endsWith("s") ? word.slice(0, -1) : word;
    });
}

export function ingredientNames(
  recipes: { ingredients: { name: string }[] }[],
) {
  const names = new Map<string, string>();
  for (const recipe of recipes) {
    for (const { name } of recipe.ingredients) {
      const key = ingredientKey(name);
      if (!names.has(key)) names.set(key, name);
    }
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b, "fr"));
}

type Ingredient = { name: string; unit: string; qty: number | null };
type Measure = { label: string; base: string; factor: number };
const measures = new Map<string, Measure>();
const unitKey = (value: string) => searchText(value).replaceAll(".", "");

function register(
  label: string,
  aliases: string[] = [],
  base = label,
  factor = 1,
) {
  for (const alias of [label, ...aliases])
    measures.set(unitKey(alias), { label, base, factor });
}
register("", ["pièce", "pièces", "unité", "unités", "u"]);
register("g", ["gr", "gramme", "grammes"]);
register("kg", ["kilo", "kilos", "kilogramme", "kilogrammes"], "g", 1000);
register("ml", ["millilitre", "millilitres"]);
register("cl", ["centilitre", "centilitres"], "ml", 10);
register("dl", ["décilitre", "décilitres"], "ml", 100);
register("l", ["litre", "litres"], "ml", 1000);
for (const type of ["soupe", "café"]) {
  register("c. à " + type, [
    "ca" + type[0],
    "c a " + type[0],
    ...["cuillère", "cuillères", "cuiller", "cuillers", "cuill", "c"].map(
      (word) => word + " à " + type,
    ),
  ]);
}
register("gousse", ["gousses", "gou."]);
register("bouquet", ["bouquets", "bou."]);
register("morceau", ["morceaux"]);
for (const label of [
  "sachet",
  "pincée",
  "poignée",
  "botte",
  "tranche",
  "feuille",
  "dose",
  "goutte",
  "tête",
  "bûche",
  "boule",
  "verre",
  "tasse",
  "pot",
  "boîte",
  "paquet",
  "barquette",
  "branche",
  "brin",
  "plaque",
  "tablette",
  "bouteille",
  "rouleau",
  "cube",
  "rondelle",
  "filet",
  "brique",
  "flacon",
  "bâton",
  "portion",
  "barre",
  "bol",
  "louche",
  "pointe",
])
  register(label, [label + "s"]);

export function suggestUnits(query: string, custom: string[] = []) {
  const key = unitKey(query);
  const result = new Set<string>();
  for (const [alias, { label }] of measures)
    if (label && alias.startsWith(key)) result.add(label);
  for (const unit of custom)
    if (unitKey(unit).startsWith(key) && !measures.has(unitKey(unit)))
      result.add(clean(unit));
  return [...result];
}

const connector =
  /^(?:de\s+(?:la\s+|l['’]\s*)?|des\s+|du\s+|d['’]\s*|l['’]\s*)/i;
export function withoutConnector(name: string) {
  return name.replace(connector, "") || name;
}

function splitMeasure(name: string, qty: number | null) {
  const words = name.split(" ");
  const start = /^(?:petite?s?|grosses?|grandes?)$/i.test(words[0]) ? 1 : 0;
  for (let n = Math.min(words.length - 1, start + 3); n > start; n--) {
    const measure = measures.get(unitKey(words.slice(start, n).join(" ")));
    if (!measure) continue;
    const rest = words
      .slice(n)
      .join(" ")
      .replace(/^(?:rases?|bombées?) +/i, "");
    if (qty === null && !connector.test(rest)) continue;
    // A filet can be a cut of meat rather than a drizzle.
    if (
      measure.label === "filet" &&
      !/^(?:huile|vinaigre|citron|jus|eau|crème)\b/i.test(
        withoutConnector(rest),
      )
    )
      continue;
    return { unit: measure.label, name: rest };
  }
  return { unit: "", name };
}

function ingredientCase(name: string) {
  if (
    /^(?:Nutella|Maïzena|Tabasco|Philadelphia|Kiri|Coca-Cola|Ricard|Chimay|La Vache qui rit)(?!\p{L})|^\p{Lu}{2,}(?!\p{L})/u.test(
      name,
    )
  )
    return name;
  return name.replace(/^\p{Lu}/u, (first) => first.toLowerCase());
}

export function normalizeIngredient(input: Ingredient): Ingredient {
  const qty = input.qty;
  let unit = measures.get(unitKey(input.unit))?.label ?? clean(input.unit);
  let name = input.name.trim().replace(/\s+/g, " ");
  if (!unit) ({ unit, name } = splitMeasure(name, qty));
  return { qty, unit, name: ingredientCase(withoutConnector(name)) };
}

export function displayUnit(unit: string, qty: number | null) {
  if (qty === null || qty < 2) return unit;
  const plural = unit + (unit === "morceau" ? "x" : "s");
  return measures.get(unitKey(plural))?.label === unit ? plural : unit;
}

export function capitalizeItem(text: string) {
  return text.replace(/^\p{Ll}/u, (letter) => letter.toLocaleUpperCase("fr"));
}

const qualifiers = new Set(
  `
  vert verte rouge jaune blanc blanche noir noire rose violet violette bleu bleue brun brune
  doux douce petit petite grand grande moyen moyenne gros grosse entier entière frais fraîche
  mûr mûre dur dure sec sèche nouveau nouvelle cru crue cuit cuite râpé râpée fumé fumée
  haché hachée surgelé surgelée cerise long longue rond ronde plat plate blond blonde
  confit confite séché séchée émincé émincée pelé pelée grillé grillée
`
    .trim()
    .split(/\s+/),
);

// Only inflect the counted product, leaving complements and notes untouched.
export function pluralProduct(name: string) {
  const [noun, ...rest] = name.split(" ");
  function plural(word: string) {
    if (word === "chou-fleur") return "choux-fleurs";
    if (!/^\p{Ll}+$/u.test(word) || /[sxz]$/.test(word)) return word;
    if (
      word === "chou" ||
      (/(?:au|eu)$/.test(word) && !/^(?:bleu|pneu)$/.test(word))
    )
      return word + "x";
    return word + "s";
  }
  for (let i = 0; i < rest.length && qualifiers.has(rest[i]); i++)
    rest[i] = plural(rest[i]);
  return [plural(noun), ...rest].join(" ");
}

export function shoppingMeasure(unit: string, qty: number | null) {
  const measure = measures.get(unitKey(unit));
  if (!measure || qty === null) return { unit: clean(unit), qty };
  return { unit: measure.base, qty: qty * measure.factor };
}

export function shoppingKey(name: string, unit: string, qty: number | null) {
  return JSON.stringify([ingredientKey(name), unit, qty === null]);
}

// Keep checked and manually sorted rows addressable across ingredient migrations.
export function savedShoppingKeys(keys: string[]) {
  const saved = new Map<string, string>();
  for (const key of keys) {
    let row: unknown;
    try {
      row = JSON.parse(key);
    } catch {
      continue;
    }
    if (!Array.isArray(row)) continue;
    const [name, unit, unmeasured] = row;
    if (
      typeof name !== "string" ||
      typeof unit !== "string" ||
      typeof unmeasured !== "boolean"
    )
      continue;
    const i = normalizeIngredient({ name, unit, qty: unmeasured ? null : 1 });
    const canonical = shoppingKey(
      i.name,
      shoppingMeasure(i.unit, i.qty).unit,
      i.qty,
    );
    if (!saved.has(canonical)) saved.set(canonical, key);
  }
  return saved;
}

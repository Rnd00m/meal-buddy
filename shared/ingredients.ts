function clean(value: string) {
  return value.normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ");
}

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
]);

// Keep qualifiers and accents: tomato varieties and pâte/pâté are distinct.
export function ingredientKey(name: string) {
  return clean(name)
    .replace(/^(?:de |des |du |d['’]\s*)/, "")
    .replaceAll("’", "'")
    .replaceAll("œ", "oe")
    .replace(/eaux\b/g, "eau")
    .replace(/(\p{L}{3,})s\b/gu, (word, stem: string) =>
      invariantWords.has(word) ? word : stem,
    );
}

export function searchText(value: string) {
  return clean(value)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("œ", "oe");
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

const measures = new Map<string, [string, number]>();
function register(unit: string, factor: number, ...aliases: string[]) {
  for (const alias of aliases) measures.set(alias, [unit, factor]);
}
register("", 1, "", "piece", "pieces", "unite", "unites", "u");
register("g", 1, "g", "gr", "gramme", "grammes");
register("g", 1000, "kg", "kilo", "kilos", "kilogramme", "kilogrammes");
register("ml", 1, "ml", "millilitre", "millilitres");
register("ml", 10, "cl", "centilitre", "centilitres");
register("ml", 100, "dl", "decilitre", "decilitres");
register("ml", 1000, "l", "litre", "litres");
register(
  "c. à soupe",
  1,
  "cas",
  "c a s",
  "c a soupe",
  "cuillere a soupe",
  "cuilleres a soupe",
);
register(
  "c. à café",
  1,
  "cac",
  "c a c",
  "c a cafe",
  "cuillere a cafe",
  "cuilleres a cafe",
);

export function shoppingMeasure(unit: string, qty: number | null) {
  const measure = measures.get(searchText(unit).replaceAll(".", ""));
  if (!measure || qty === null) return { unit: clean(unit), qty };
  return { unit: measure[0], qty: qty * measure[1] };
}

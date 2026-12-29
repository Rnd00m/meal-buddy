import { ingredientKey } from "./ingredients.ts";
import { searchText } from "./text.ts";
import type { Card } from "./model.ts";

export const MAX_SUGGESTIONS = 12;
export type CatalogEntry = {
  key: string;
  name: string;
  aliases: string[];
  recipeIds: string[];
  units: string[];
};
type Source = Pick<Card, "id" | "ingredients">;

// Never fold accents in identity keys: pâte, pâtes and pâté are different.
export function ingredientCatalog(
  recipes: Source[],
  history: string[] = [],
): CatalogEntry[] {
  const index = new Map<string, CatalogEntry>();
  for (const recipe of recipes) {
    for (const { name, unit } of recipe.ingredients) {
      const key = ingredientKey(name);
      if (!key) continue;
      const entry: CatalogEntry = index.get(key) ?? {
        key,
        name,
        aliases: [],
        recipeIds: [],
        units: [],
      };
      if (!entry.recipeIds.includes(recipe.id)) entry.recipeIds.push(recipe.id);
      if (!entry.aliases.includes(name)) entry.aliases.push(name);
      if (unit && !entry.units.includes(unit)) entry.units.push(unit);
      index.set(key, entry);
    }
  }
  for (const name of history) {
    const key = ingredientKey(name);
    if (!key) continue;
    const entry = index.get(key);
    if (!entry)
      index.set(key, { name, key, aliases: [name], recipeIds: [], units: [] });
    else if (!entry.aliases.includes(name)) entry.aliases.push(name);
  }
  return [...index.values()].sort((a, b) => a.name.localeCompare(b.name, "fr"));
}
export function findIngredients(entries: CatalogEntry[], query: string) {
  const key = ingredientKey(query);
  const text = searchText(key);
  const rank = (entry: CatalogEntry) =>
    entry.key === key ? 0 : searchText(entry.key).startsWith(text) ? 1 : 2;
  return entries
    .filter(
      (entry) =>
        searchText(entry.key).includes(text) ||
        entry.aliases.some((alias) =>
          searchText(alias).includes(searchText(query)),
        ),
    )
    .sort(
      (a, b) => rank(a) - rank(b) || b.recipeIds.length - a.recipeIds.length,
    );
}
export function recipeIdsForIngredient(entries: CatalogEntry[], query: string) {
  return new Set(
    findIngredients(entries, query).flatMap((entry) => entry.recipeIds),
  );
}

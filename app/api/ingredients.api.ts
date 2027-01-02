import { computed, type Ref } from "vue";
import {
  findIngredients,
  recipeIdsForIngredient,
  MAX_SUGGESTIONS,
} from "@shared/catalog";
import { catalog } from "@/stores/cookbook";
// Derive from the synchronized snapshot, including offline updates. No network request per keystroke.
export function ingredientSuggestions(query: string) {
  return findIngredients(catalog.value, query)
    .slice(0, MAX_SUGGESTIONS)
    .map((entry) => entry.name);
}
export function useIngredientMatches(search: Ref<string>) {
  return computed(() =>
    search.value.trim()
      ? recipeIdsForIngredient(catalog.value, search.value)
      : undefined,
  );
}

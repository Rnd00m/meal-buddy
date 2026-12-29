import { computed, ref, watch, type Ref } from "vue";
import {
  LayoutGrid,
  Heart,
  Martini,
  Salad,
  Utensils,
  CakeSlice,
  Croissant,
} from "@lucide/vue";
import { state } from "@/stores/cookbook";
import { useIngredientMatches } from "@/api/ingredients.api";
import { searchText } from "@shared/text";
import type { Card, Meal } from "@shared/model";
const categoryFilters = [
  ["Apéritif", Martini],
  ["Entrée", Salad],
  ["Plat", Utensils],
  ["Dessert", CakeSlice],
  ["Petit-déjeuner", Croissant],
  ["Boisson", Utensils],
  ["Autre", Utensils],
] as const;
export const categories = categoryFilters.map(([name]) => name);
export const filters = [
  ["Toutes", LayoutGrid],
  ["Favoris", Heart],
  ...categoryFilters,
] as const;
export function useRecipeFilters(replacement: Ref<Meal | undefined>) {
  const selectedTags = ref<string[]>([]);
  watch(
    () => state.value.tags,
    (tags) => {
      const valid = selectedTags.value.filter((id) =>
        tags.some((tag) => tag.id === id),
      );
      if (valid.length !== selectedTags.value.length)
        selectedTags.value = valid;
    },
  );
  type Filter = (typeof filters)[number][0];
  const search = ref("");
  const matches = useIngredientMatches(search);
  const filter = ref<Exclude<Filter, "Toutes">>();

  const activeFilter = computed(
    () => filter.value ?? (selectedTags.value.length ? undefined : "Toutes"),
  );
  function toggleFilter(name: Filter) {
    if (name === "Toutes") {
      filter.value = undefined;
      selectedTags.value = [];
    } else {
      filter.value = filter.value === name ? undefined : name;
    }
  }
  function resetFilters() {
    toggleFilter("Toutes");
    search.value = "";
  }

  const favorite = (r: Card) =>
    r.isFavorite ?? r.fans?.includes(state.value.email) ?? false;
  const list = computed(() => {
    const query = searchText(search.value);
    return state.value.recipes.filter(
      (r) =>
        r.id !== replacement.value?.recipeId &&
        selectedTags.value.every((id) => r.tagIds?.includes(id)) &&
        (!filter.value ||
          filter.value === r.category ||
          (filter.value === "Favoris" && favorite(r))) &&
        (!query ||
          searchText(r.title).includes(query) ||
          matches.value?.has(r.id)),
    );
  });
  watch(() => state.value.email, resetFilters);
  return {
    search,
    filter,
    activeFilter,
    selectedTags,
    toggleFilter,
    resetFilters,
    list,
    favorite,
  };
}

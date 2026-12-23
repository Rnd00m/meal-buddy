import { backToCookbook } from "./useRecipePage";
import { computed, ref, watch, provide, inject, type InjectionKey } from "vue";
import type { Card, Meal } from "@shared/model";
import {
  state,
  basket,
  basketId,
  tab,
  recipeId,
  authorized,
} from "@/stores/cookbook";
import { send } from "@/stores/actions";
import { menuTitle } from "@/features/planning/menu";
import { useNotifications } from "@/composables/useNotifications";
import { useRecipeFilters } from "./useRecipeFilters";

const key: InjectionKey<ReturnType<typeof provideRecipeBook>> =
  Symbol("recipeBook");

export function provideRecipeBook() {
  const notify = useNotifications();
  const replacement = ref<Meal>();
  const filters = useRecipeFilters(replacement);
  const basketRecipes = computed(
    () =>
      new Map(basket.value?.meals.map((meal) => [meal.recipeId, meal.count])),
  );
  function basketAction(recipe: Card) {
    if (basketRecipes.value.has(recipe.id)) return "Déjà dans le panier";
    return replacement.value
      ? "Remplacer par " + recipe.title
      : "Ajouter au panier";
  }
  const original = computed(() =>
    state.value.recipes.find((r) => r.id === replacement.value?.recipeId),
  );
  function startReplacement(meal: Meal) {
    basketId.value = basket.value.id;
    replacement.value = meal;
    filters.resetFilters();
    tab.value = "Recettes";
    window.scrollTo(0, 0);
  }
  watch(tab, (page) => {
    if (page !== "Recettes") replacement.value = undefined;
  });
  const servings = ref<Record<string, number>>({});
  function selectedCount(recipe: Card) {
    return (
      basketRecipes.value.get(recipe.id) ??
      servings.value[recipe.id] ??
      replacement.value?.count ??
      basket.value?.defaultServings ??
      recipe.servings
    );
  }
  watch([() => basket.value?.id, replacement], () => {
    servings.value = {};
  });
  function addToBasket(id: string, count: number) {
    if (!authorized(!!basket.value) || basketRecipes.value.has(id)) return;
    const target = basket.value;
    const previous = replacement.value;
    send(
      "meal",
      {
        ...previous,
        basket: target?.id,
        title: target ? undefined : menuTitle(),
        recipeId: id,
        count,
      },
      (result: { basketId: string }) => {
        basketId.value = result.basketId;
        delete servings.value[id];
        if (previous && recipeId.value === id) backToCookbook();
        if (previous) tab.value = "Paniers";
        notify.success(
          (previous ? "Repas remplacé · " : "Ajouté au panier · ") +
            basket.value.title,
        );
      },
    );
  }

  const book = {
    filters,
    replacement,
    original,
    servings,
    selectedCount,
    basketRecipes,
    basketAction,
    addToBasket,
    startReplacement,
  };
  provide(key, book);
  return book;
}

export function useRecipeBook() {
  const book = inject(key);
  if (!book) throw new Error("Missing recipe book provider");
  return book;
}

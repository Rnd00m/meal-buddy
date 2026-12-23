import { nextTick, onUnmounted, watch } from "vue";
import { current, dialog, open, recipeId, state, tab } from "@/stores/cookbook";

const prefix = "#/recettes/";

export function showRecipe(id: string) {
  history.pushState(
    { fromCookbook: true },
    "",
    prefix + encodeURIComponent(id),
  );
  recipeId.value = id;
}

export function backToCookbook() {
  if (history.state?.fromCookbook) history.back();
  else {
    history.replaceState(null, "", location.pathname + location.search);
    recipeId.value = "";
  }
}

export function useRecipePage() {
  const title = document.title;
  const restoration = history.scrollRestoration;
  history.scrollRestoration = "manual";
  let origin: { top: number; tab: string; trigger: Element | null } | undefined;
  function readLocation() {
    const hash = location.hash;
    const id = state.value.recipes.find(
      (recipe) => prefix + encodeURIComponent(recipe.id) === hash,
    )?.id;
    if (hash.startsWith(prefix) && !id)
      history.replaceState(null, "", location.pathname + location.search);
    if (recipeId.value !== (id ?? "")) {
      open("");
      recipeId.value = id ?? "";
    }
  }
  watch(current, async (recipe, previous) => {
    document.title = recipe ? recipe.title + " · Meal Buddy" : title;
    if (recipe?.id === previous?.id) return;
    if (recipe) {
      if (!previous)
        origin = {
          top: window.scrollY,
          tab: tab.value,
          trigger: document.activeElement,
        };
      await nextTick();
      window.scrollTo(0, 0);
      return;
    }
    // A family member may have removed the recipe while we were reading it.
    if (dialog.value === "Modifier la recette") open("");
    if (location.hash.startsWith(prefix)) backToCookbook();
    const saved = origin;
    origin = undefined;
    await nextTick();
    if (saved?.tab === tab.value) {
      if (saved.trigger instanceof HTMLElement)
        saved.trigger.focus({ preventScroll: true });
      window.scrollTo(0, saved.top);
    } else window.scrollTo(0, 0);
  });
  function escape(event: KeyboardEvent) {
    if (
      event.key === "Escape" &&
      current.value &&
      !event.defaultPrevented &&
      !dialog.value &&
      !document.querySelector('[role="dialog"], [role="alertdialog"]')
    )
      backToCookbook();
  }
  window.addEventListener("popstate", readLocation);
  window.addEventListener("keydown", escape);
  onUnmounted(() => {
    history.scrollRestoration = restoration;
    window.removeEventListener("popstate", readLocation);
    window.removeEventListener("keydown", escape);
  });
  return readLocation;
}

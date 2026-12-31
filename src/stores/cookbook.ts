import { normalizeIngredient } from "@shared/ingredients";
import { ingredientCatalog } from "@shared/catalog";
import { ref, shallowRef, computed } from "vue";
import { projectBaskets, type BasketEdit } from "@shared/basketEdits";
import type { State } from "@shared/model";
import { offline } from "@/pwa/pwa";

type LocalState = State & { userId?: string };
export const empty = (): LocalState => ({
  name: "",
  email: "",
  family: "",
  members: [],
  recipes: [],
  tags: [],
  baskets: [],
});
export const snapshot = shallowRef<LocalState>(empty());
export const pendingEdits = shallowRef<BasketEdit[]>([]);
// Offline snapshots can predate the ingredient migration.
const recipes = computed(() =>
  snapshot.value.recipes.map((recipe) => ({
    ...recipe,
    ingredients: recipe.ingredients.map(normalizeIngredient),
  })),
);
export const catalog = computed(() =>
  ingredientCatalog(recipes.value, snapshot.value.ingredientHistory),
);
export const state = computed<LocalState>(() => ({
  ...snapshot.value,
  recipes: recipes.value,
  baskets: projectBaskets(snapshot.value.baskets, pendingEdits.value),
}));
export const tab = ref("Recettes"),
  dialog = ref(""),
  error = ref(""),
  pendingAction = ref(""),
  busy = computed(() => !!pendingAction.value),
  basketId = ref(""),
  recipeId = ref("");
export const basket = computed(
  () =>
    state.value.baskets.find((b) => b.id === basketId.value) ??
    state.value.baskets[0],
);
export const current = computed(() =>
  state.value.recipes.find((r) => r.id === recipeId.value),
);
export function open(title: string) {
  error.value = "";
  dialog.value = title;
}
export function requireConnection() {
  if (!offline.value) return true;
  error.value = "Cette action nécessite une connexion Internet.";
  return false;
}
export function authorized(allowOffline = false) {
  if (!allowOffline && !requireConnection()) return false;
  if (state.value.userId) return true;
  open("Connexion");
  return false;
}
export function report(e: unknown) {
  error.value = e instanceof Error ? e.message : "Erreur de connexion";
}

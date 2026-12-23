import { ref, shallowRef, computed } from "vue";
import { projectBaskets, type BasketEdit } from "@/services/basketEdits";
import type { State } from "@shared/model";
import { offline } from "@/pwa/pwa";

export const empty = (): State => ({
  name: "",
  email: "",
  family: "",
  members: [],
  recipes: [],
  tags: [],
  baskets: [],
});
export const snapshot = shallowRef<State>(empty());
export const pendingEdits = shallowRef<BasketEdit[]>([]);
export const state = computed<State>(() => ({
  ...snapshot.value,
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
export function showRecipe(id: string) {
  recipeId.value = id;
  open("Recette");
}
export function requireConnection() {
  if (!offline.value) return true;
  error.value = "Cette action nécessite une connexion Internet.";
  return false;
}
export function authorized(allowOffline = false) {
  if (!allowOffline && !requireConnection()) return false;
  if (state.value.email) return true;
  open("Connexion");
  return false;
}
export function report(e: unknown) {
  error.value = e instanceof Error ? e.message : "Erreur de connexion";
}

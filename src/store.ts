import { ref, computed } from "vue";
import type { State } from "../shared/model";
export const state = ref<State>({
  name: "",
  email: "",
  family: "",
  members: [],
  recipes: [],
  baskets: [],
});
export const tab = ref("Recettes"),
  dialog = ref(""),
  error = ref(""),
  busy = ref(false),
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
export function authorized() {
  if (state.value.email) return true;
  open("Connexion");
  return false;
}
let revision = 0;
export async function refresh() {
  const ticket = ++revision;
  try {
    const res = await fetch("/api/state");
    if (!res.ok) throw Error();
    const data = await res.json();
    if (ticket !== revision) return false;
    state.value = data;
    return true;
  } catch {
    if (ticket === revision)
      error.value = "Synchronisation impossible. Vérifiez la connexion.";
    return false;
  }
}
export async function send<T = unknown>(
  action: string,
  body: unknown = {},
  done: (result: T) => void = () => open(""),
) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    const res = await fetch("/api/" + action, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.status === 429)
      throw Error("Trop de requêtes. Réessayez dans une minute.");
    const result = await res.json();
    if (!res.ok) throw Error(result.message);
    if (action !== "import" && !(await refresh())) return;
    done(result);
  } catch (e) {
    error.value = e instanceof Error ? e.message : "Erreur réseau";
  } finally {
    busy.value = false;
  }
}

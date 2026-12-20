import { ref, computed } from "vue";
import { recipe, type State, type Recipe } from "../shared/model";
import { client, supabase } from "./utils/supabase";
import { cookbookSync } from "./sync";
import { isStored, removePhoto, uploadPhoto } from "./utils/photos";

const empty = (): State => ({
  name: "",
  email: "",
  family: "",
  members: [],
  recipes: [],
  baskets: [],
});
export const state = ref<State>(empty());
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
const pendingChecks = ref(new Map<string, boolean>());
const checkId = (id: string, key: string) => id + ":" + key;

export function isChecked(key: string) {
  const { id, checked } = basket.value;
  return pendingChecks.value.get(checkId(id, key)) ?? checked.includes(key);
}

// Keep only the latest intent per item while its previous write is in flight.
export async function setChecked(key: string, checked: boolean) {
  const id = basket.value.id;
  const item = checkId(id, key);
  const pending = pendingChecks.value;
  const saving = pending.has(item);
  pending.set(item, checked);
  if (saving) return;
  error.value = "";
  try {
    while (pending.has(item)) {
      const desired = pending.get(item);
      await change("check", { basket: id, key, checked: desired });
      if (pending.get(item) === desired) break;
    }
  } catch (e) {
    if (pending.has(item)) report(e);
  } finally {
    pending.delete(item);
  }
}

const sync = cookbookSync(
  (data) => {
    state.value = data;
  },
  (message) => (error.value = message),
);
let authChange = false;
async function switchUser(uid: string) {
  if (sync.user !== uid) {
    pendingChecks.value.clear();
    sync.connect(uid);
    state.value = empty();
    recipeId.value = "";
    basketId.value = "";
  }
  if (uid) {
    await sync.update();
    return;
  }
  const res = await fetch("/api/examples");
  if (!res.ok) throw new Error("Exemples indisponibles");
  const recipes = await res.json();
  if (!sync.user) state.value = { ...empty(), recipes };
}
function report(e: unknown) {
  error.value = e instanceof Error ? e.message : "Erreur de connexion";
}
export async function initialize() {
  if (supabase) {
    supabase.auth.onAuthStateChange((event, session) => {
      const uid = session?.user.id ?? "";
      if (event === "INITIAL_SESSION" || authChange || uid === sync.user)
        return;
      setTimeout(() => {
        open("");
        void switchUser(uid).catch(report);
      }, 0);
    });
  }
  try {
    const session = await supabase?.auth.getSession();
    await switchUser(session?.data.session?.user.id ?? "");
  } catch (e) {
    report(e);
  }
}
type Payload = {
  id?: string;
  email?: string;
  name?: string;
  password?: string;
  recipe?: Recipe;
  photo?: Blob;
  url?: string;
  [key: string]: unknown;
};
async function authenticate(action: string, body: Payload) {
  const auth = client().auth;
  authChange = true;
  try {
    if (action === "logout") {
      const { error } = await auth.signOut({ scope: "local" });
      if (error) throw new Error("Déconnexion impossible.");
      await switchUser("");
      return {};
    }
    const credentials = { email: body.email!.trim(), password: body.password! };
    const registration = action === "register";
    const { data, error } = registration
      ? await auth.signUp({
          ...credentials,
          options: { data: { name: body.name!.trim() } },
        })
      : await auth.signInWithPassword(credentials);
    if (error)
      throw new Error(
        registration
          ? "Inscription impossible. Vérifiez votre adresse et votre mot de passe."
          : error.code === "email_not_confirmed"
            ? "Confirmez votre adresse e-mail avant de vous connecter."
            : "Identifiants incorrects",
      );
    if (!data.session) return { confirmEmail: true };
    await switchUser(data.session.user.id);
    return {};
  } finally {
    authChange = false;
  }
}
async function importRecipe(url: string) {
  const { data } = await client().auth.getSession();
  const response = await fetch("/api/import", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + data.session?.access_token,
    },
    body: JSON.stringify({ url }),
  });
  if (response.status === 429)
    throw new Error("Trop de requêtes. Réessayez dans une minute.");
  const result = await response.json();
  if (!response.ok) throw new Error(result.message);
  return result;
}
async function cleanup(path: string) {
  try {
    await removePhoto(path);
  } catch {
    error.value = "La suppression du fichier photo a échoué.";
  }
}
async function change(action: string, body: Payload) {
  const { photo, ...args } = body;
  const expected = sync.space;
  if (!expected) throw new Error("Reconnectez-vous à votre compte.");
  let uploaded = "";
  if (action === "save") {
    const parsed = recipe.safeParse(args.recipe);
    if (!parsed.success) throw new Error("Vérifiez les champs de la recette.");
    args.recipe = parsed.data;
    if (photo) {
      if (args.recipe.image)
        throw new Error("Choisissez une seule source de photo.");
      uploaded = await uploadPhoto(expected, photo);
      args.recipe.image = uploaded;
    }
  }
  const { data, error: err } = await client().rpc("meal_change", {
    act: action,
    args,
    expected,
  });
  if (err) {
    if (uploaded) await cleanup(uploaded);
    throw new Error(
      err.code === "P0001"
        ? err.message
        : "Enregistrement impossible. Vérifiez la connexion et les migrations Supabase.",
    );
  }
  const removed = data.removedPhoto;
  if (removed && isStored(removed)) void cleanup(removed);
  if (action !== "invite") await sync.update(data.stamp);
  return data;
}
export async function send<T = unknown>(
  action: string,
  body: Payload = {},
  done: (result: T) => void = () => open(""),
) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    if (["login", "register", "logout"].includes(action))
      done((await authenticate(action, body)) as T);
    else if (action === "import") done(await importRecipe(body.url!));
    else done(await change(action, body));
  } catch (e) {
    report(e);
  } finally {
    busy.value = false;
  }
}

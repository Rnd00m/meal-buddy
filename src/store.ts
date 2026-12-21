import { clearCookbook, readCookbook, saveCookbook } from "./utils/offline";
import { offline } from "./pwa";
import { ref, computed, watch } from "vue";
import {
  maxPhotos,
  photoSource,
  recipe,
  type State,
  type Recipe,
  type Card,
} from "../shared/model";
import { client, supabase } from "./utils/supabase";
import { cookbookSync } from "./sync";
import { isStored, removePhotos, uploadPhoto } from "./utils/photos";

const empty = (): State => ({
  name: "",
  email: "",
  family: "",
  members: [],
  recipes: [],
  tags: [],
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
function requireConnection() {
  if (!offline.value) return true;
  error.value = "Cette action nécessite une connexion Internet.";
  return false;
}
export function authorized() {
  if (!requireConnection()) return false;
  if (state.value.email) return true;
  open("Connexion");
  return false;
}
const pendingChecks = ref(new Map<string, boolean>());
const checkId = (id: string, key: string) => id + ":" + key;

const pendingOrders = ref(new Map<string, string[]>());
const orderId = (id: string, checked: boolean) => id + ":" + checked;

export const shoppingOrder = computed(() => {
  const b = basket.value;
  if (!b) return { unchecked: [], checked: [] };
  const unchecked =
    pendingOrders.value.get(orderId(b.id, false)) ?? b.shoppingOrder ?? [];
  const checked = new Set(
    pendingOrders.value.get(orderId(b.id, true)) ?? b.checked,
  );
  for (const [id, value] of pendingChecks.value) {
    if (!id.startsWith(b.id + ":")) continue;
    const key = id.slice(b.id.length + 1);
    if (value) checked.add(key);
    else checked.delete(key);
  }
  return { unchecked, checked: [...checked] };
});

export async function reorderShopping(keys: string[], checked: boolean) {
  if (!requireConnection()) return;
  const id = basket.value.id;
  const group = orderId(id, checked);
  const pending = pendingOrders.value;
  const saving = pending.has(group);
  pending.set(group, keys);
  if (saving) return;
  error.value = "";
  try {
    while (pending.has(group)) {
      const latest = pending.get(group);
      await change("reorder", { basket: id, keys: latest, checked });
      if (pending.get(group) === latest) break;
    }
  } catch (e) {
    if (pending.has(group)) report(e);
  } finally {
    pending.delete(group);
  }
}

// Keep only the latest intent per item while its previous write is in flight.
export async function setChecked(key: string, checked: boolean) {
  if (!requireConnection()) return;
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
    void saveCookbook(sync.user, data).catch(() => {
      error.value = "Le carnet n’a pas pu être enregistré hors connexion.";
    });
  },
  (message) => {
    if (!offline.value) error.value = message;
  },
);
let authChange = false;
async function switchUser(uid: string, email = "") {
  if (sync.user !== uid) {
    pendingChecks.value.clear();
    pendingOrders.value.clear();
    sync.connect(uid);
    state.value = empty();
    recipeId.value = "";
    basketId.value = "";
  }
  if (!uid) {
    await clearCookbook().catch(() =>
      report(new Error("Impossible d’effacer le carnet hors connexion.")),
    );
  }
  if (offline.value) {
    if (uid) {
      const cached = await readCookbook(uid);
      if (cached && sync.user === uid && offline.value)
        state.value = { ...empty(), ...cached, email };
    }
    return;
  }
  if (uid) {
    await sync.update();
    return;
  }
  const res = await fetch("/api/examples");
  if (!res.ok) throw new Error("Exemples indisponibles");
  const recipes: Card[] = await res.json();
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
        void switchUser(uid, session?.user.email).catch(report);
      }, 0);
    });
  }
  watch(offline, (disconnected) => {
    if (!disconnected) void restoreSession();
  });
  await restoreSession();
}
async function restoreSession() {
  try {
    const session = await supabase?.auth.getSession();
    const user = session?.data.session?.user;
    await switchUser(user?.id ?? "", user?.email);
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
  photos?: (string | Blob)[];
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
async function cleanup(paths: string[]) {
  const files = paths.filter(isStored);
  if (!files.length) return;
  try {
    await removePhotos(files);
  } catch {
    error.value = "La suppression des photos a échoué.";
  }
}
async function change(action: string, body: Payload) {
  const { photos = [], ...args } = body;
  const expected = sync.space;
  if (!expected) throw new Error("Reconnectez-vous à votre compte.");
  const uploaded: string[] = [];
  if (action === "save") {
    const parsed = recipe.safeParse(args.recipe);
    if (!parsed.success) throw new Error("Vérifiez les champs de la recette.");
    const sources = photos.filter(
      (photo): photo is string => typeof photo === "string",
    );
    if (
      photos.length > maxPhotos ||
      new Set(sources).size !== sources.length ||
      sources.some((source) => !photoSource.safeParse(source).success)
    )
      throw new Error("Vérifiez les liens des photos et retirez les doublons.");
    const images: string[] = [];
    try {
      for (const photo of photos) {
        if (typeof photo === "string") images.push(photo);
        else {
          const path = await uploadPhoto(expected, photo);
          uploaded.push(path);
          images.push(path);
        }
      }
    } catch (e) {
      await cleanup(uploaded);
      throw e;
    }
    args.recipe = {
      ...parsed.data,
      image: images[0] ?? "",
      extraImages: images.slice(1),
    };
    // Older databases must reject a gallery rather than silently dropping photos.
    if (images.length > 1) action = "saveGallery";
  }
  const { data, error: err } = await client().rpc("meal_change", {
    act: action,
    args,
    expected,
  });
  if (err) {
    await cleanup(uploaded);
    if (
      err.message === "Action inconnue" &&
      ["saveTag", "deleteTag", "patchRecipeTags", "reorderTags"].includes(
        action,
      )
    )
      throw new Error(
        "Appliquez la migration Supabase des tags avant de les modifier.",
      );
    throw new Error(
      err.code === "P0001"
        ? err.message
        : "Enregistrement impossible. Vérifiez la connexion et les migrations Supabase.",
    );
  }
  void cleanup(
    data.removedPhotos ?? (data.removedPhoto ? [data.removedPhoto] : []),
  );
  if (action !== "invite") await sync.update(data.stamp);
  return data;
}
export async function send<T = unknown>(
  action: string,
  body: Payload = {},
  done: (result: T) => void = () => open(""),
) {
  if (busy.value || !requireConnection()) return;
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

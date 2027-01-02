import { watch } from "vue";
import { request, RequestError } from "@/api/client";
import { loadExamples } from "@/api/examples.api";
import { clearCookbook, readCookbook, saveCookbook } from "@/services/offline";
import {
  loadQueue,
  resetQueue,
  flushQueue,
  storageWarning,
} from "./basketQueue";
import { offline, connectionLost } from "@/pwa/pwa";
import { client, supabase, recovering } from "@/services/supabase";
import { retryPhotoCleanup } from "@/services/photos";

import { cookbookSync } from "@/services/sync";
import {
  empty,
  snapshot,
  recipeId,
  basketId,
  error,
  open,
  report,
} from "./cookbook";

let queueSpace = "";
export const sync = cookbookSync(
  async (data) => {
    const { user, space } = sync;
    if (queueSpace !== space || data.generation !== snapshot.value.generation) {
      queueSpace = space;
      await loadQueue(data.accountId ?? user, space, data.generation);
      if (sync.user !== user || sync.space !== space) return;
    }
    snapshot.value = { ...data, userId: user };
    await saveCookbook(user, space, data).catch(() => {
      storageWarning.value = true;
    });
    void flushQueue(sync);
  },
  (message) => {
    if (!offline.value) error.value = message;
  },
);
let authChange = false;
let generation = 0;
const selectedKey = (uid: string) => "meal-buddy:basket:" + uid;
watch(basketId, (id) => {
  const uid = snapshot.value.userId;
  if (uid && id) {
    try {
      localStorage.setItem(selectedKey(uid), id);
    } catch {
      storageWarning.value = true;
    }
  }
});
function selectBasket(uid: string) {
  try {
    basketId.value = localStorage.getItem(selectedKey(uid)) ?? "";
  } catch {
    storageWarning.value = true;
  }
}
function resetBook() {
  generation++;
  resetQueue();
  queueSpace = "";
  sync.connect("");
  snapshot.value = empty();
  recipeId.value = "";
  basketId.value = "";
}
async function forgetBook() {
  resetBook();
  await clearCookbook().catch(() =>
    report(new Error("Impossible d’effacer le carnet hors connexion.")),
  );
}

// Only a server response may start synchronization. A device snapshot can
// hydrate the UI and shopping queue without starting an authenticated session.
async function openOffline(expectedUser?: string) {
  connectionLost();
  if (snapshot.value.userId) return;
  const run = generation;
  try {
    const cached = await readCookbook();
    if (
      !cached ||
      run !== generation ||
      (expectedUser && cached.owner !== expectedUser)
    )
      return;
    const { owner, space } = cached;
    queueSpace = space;
    await loadQueue(cached.accountId ?? owner, space, cached.generation);
    if (run !== generation || !offline.value || sync.space) return;
    snapshot.value = {
      ...empty(),
      userId: owner,
      revision: cached.revision,
      accountId: cached.accountId,
      generation: cached.generation,
      recipes: cached.recipes,
      baskets: cached.baskets,
      tags: cached.tags ?? [],
      shoppingHistory: cached.shoppingHistory ?? [],
      ingredientHistory: cached.ingredientHistory ?? [],
      name: cached.name,
    };
    selectBasket(owner);
  } catch {
    storageWarning.value = true;
  }
}

async function switchUser(uid: string) {
  if (!uid) {
    await forgetBook();
    if (!navigator.onLine) return connectionLost();
    const run = generation;
    const recipes = await loadExamples();
    if (run === generation && !sync.user) {
      snapshot.value = { ...empty(), recipes };
      offline.value = false;
    }
    return;
  }
  if (sync.user !== uid) {
    if (snapshot.value.userId !== uid) {
      resetBook();
      const run = generation;
      try {
        const cached = await readCookbook();
        if (run !== generation) return;
        if (cached && cached.owner !== uid) await clearCookbook();
      } catch {
        storageWarning.value = true;
      }
      if (run !== generation) return;
      selectBasket(uid);
    }
    if (!navigator.onLine) return openOffline(uid);
    if (import.meta.env.DEV_DATABASE_MISSING) {
      error.value =
        "Complétez DATABASE_URL dans .env.local avec le mot de passe PostgreSQL, puis relancez pnpm dev.";
      return openOffline(uid);
    }
    sync.connect(uid);
  }
  const run = generation;
  if (!navigator.onLine) return openOffline(uid);
  try {
    try {
      await sync.update();
    } catch (e) {
      if (!(
        e instanceof RequestError &&
        e.status === 404 &&
        run === generation
      ))
        throw e;
      await request("/session/confirm", "POST", {});
      if (run !== generation) return;
      await sync.update();
    }
  } catch (e) {
    if (run !== generation) return;
    if (e instanceof RequestError && (e.status === 401 || e.status === 403)) {
      await forgetBook();
      offline.value = !navigator.onLine;
      report(e);
      return;
    }
    if (offline.value) return openOffline(uid);
    throw e;
  }
  if (run !== generation) return;
  if (offline.value)
    await loadQueue(
      snapshot.value.accountId ?? uid,
      sync.space,
      snapshot.value.generation,
    );
  if (run !== generation || !navigator.onLine) return;
  offline.value = false;
  void flushQueue(sync);
  void retryPhotoCleanup(sync.space).catch(report);
}

let restoring = false;
function reconnectOnFocus() {
  if (
    !offline.value ||
    document.hidden ||
    !navigator.onLine ||
    restoring ||
    authChange
  )
    return;
  void restoreSession();
}
export async function initialize() {
  supabase?.auth.onAuthStateChange((event, session) => {
    if (event === "PASSWORD_RECOVERY") recovering.value = true;
    if (event === "SIGNED_OUT") recovering.value = false;
    if (event === "INITIAL_SESSION" || authChange) return;
    const uid = session?.user.id ?? "";
    if (!uid && event !== "SIGNED_OUT") return;
    if (uid && (!navigator.onLine || uid === sync.user)) return;
    setTimeout(() => {
      if (authChange || (uid && uid === sync.user)) return;
      open("");
      void switchUser(uid).catch(report);
    }, 0);
  });
  window.addEventListener("focus", reconnectOnFocus);
  await restoreSession();
}
async function restoreSession() {
  restoring = true;
  const run = generation;
  try {
    if (!navigator.onLine) return await openOffline();
    const session = await supabase?.auth.getSession();
    if (run !== generation) return;
    if (session?.error) throw session.error;
    await switchUser(session?.data.session?.user.id ?? "");
  } catch (e) {
    if (run !== generation) return;
    if (
      e instanceof TypeError ||
      !navigator.onLine ||
      (e instanceof Error && e.name === "AuthRetryableFetchError")
    )
      return await openOffline();
    report(e);
  } finally {
    restoring = false;
  }
}
export type Credentials = {
  signupInvitation?: string;
  familyInvitation?: string;
  email?: string;
  name?: string;
  password?: string;
};
export async function authenticate(action: string, body: Credentials) {
  const auth = client().auth;
  authChange = true;
  try {
    if (action === "logout") {
      const { error } = await auth.signOut({ scope: "local" });
      if (error) throw new Error("Déconnexion impossible.");
      try {
        localStorage.removeItem(selectedKey(sync.user));
      } catch {
        storageWarning.value = true;
      }
      await switchUser("");
      return {};
    }
    const credentials = { email: body.email!.trim(), password: body.password! };
    const registration = action === "register";
    if (
      registration &&
      Boolean(body.signupInvitation) === Boolean(body.familyInvitation)
    )
      throw new Error("Invitation requise pour créer un compte.");
    const { data, error } = registration
      ? await auth.signUp({
          ...credentials,
          options: {
            emailRedirectTo: location.origin + "/",
            data: {
              name: body.name!.trim(),
              signup_invitation: body.signupInvitation || undefined,
              family_invitation: body.familyInvitation,
            },
          },
        })
      : await auth.signInWithPassword(credentials);
    if (
      registration &&
      error &&
      (error.code === "unexpected_failure" ||
        error.message.includes("Database error saving new user"))
    )
      throw new Error(
        "Inscription impossible. L’invitation peut être expirée ou déjà utilisée.",
      );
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

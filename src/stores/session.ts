import { watch } from "vue";
import type { Card } from "@shared/model";
import { clearCookbook, readCookbook, saveCookbook } from "@/services/offline";
import {
  loadQueue,
  resetQueue,
  flushQueue,
  storageWarning,
} from "./basketQueue";
import { offline, connectionLost } from "@/pwa/pwa";
import { client, supabase, offlineIdentity } from "@/services/supabase";
import { retryPhotoCleanup } from "@/services/photos";
import { archivePhotos } from "@/services/archivePhotos";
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
  (data) => {
    if (queueSpace !== sync.space) {
      queueSpace = sync.space;
      void loadQueue(sync.user, sync.space).then(() => flushQueue(sync));
    }
    snapshot.value = data;
    void saveCookbook(sync.user, sync.space, data).catch(() => {
      storageWarning.value = true;
    });
  },
  (message) => {
    if (!offline.value) error.value = message;
  },
);
let authChange = false;
let generation = 0;
const selectedKey = (uid: string) => "meal-buddy:basket:" + uid;
watch(basketId, (id) => {
  if (sync.user && id) {
    try {
      localStorage.setItem(selectedKey(sync.user), id);
    } catch {
      storageWarning.value = true;
    }
  }
});
async function switchUser(uid: string, email = "") {
  const run = sync.user === uid ? generation : ++generation;
  if (sync.user !== uid) {
    resetQueue();
    queueSpace = "";
    sync.connect(uid);
    snapshot.value = empty();
    recipeId.value = "";
    basketId.value = "";
    if (uid) {
      try {
        const cached = await readCookbook(uid);
        if (run !== generation) return;
        basketId.value = localStorage.getItem(selectedKey(uid)) ?? "";
        if (cached && !sync.space) {
          queueSpace = cached.space;
          await loadQueue(uid, cached.space);
          if (run !== generation) return;
          if (!sync.space)
            snapshot.value = {
              ...empty(),
              recipes: cached.recipes,
              baskets: cached.baskets,
              tags: cached.tags ?? [],
              name: cached.name,
              email,
            };
        }
      } catch {
        storageWarning.value = true;
      }
    }
  }
  if (!uid) {
    await clearCookbook().catch(() =>
      report(new Error("Impossible d’effacer le carnet hors connexion.")),
    );
  }
  if (!navigator.onLine) {
    connectionLost();
    return;
  }
  if (uid) {
    await sync.update();
    if (run !== generation) return;
    if (offline.value) await loadQueue(uid, sync.space);
    if (run !== generation || !navigator.onLine) return;
    connected();
    void flushQueue(sync);
    void retryPhotoCleanup(sync.space).catch(report);
    void archivePhotos(sync, snapshot.value.recipes).catch(report);
    return;
  }
  const res = await fetch("/api/examples");
  if (!res.ok) throw new Error("Exemples indisponibles");
  const recipes: Card[] = await res.json();
  if (run === generation && !sync.user) {
    snapshot.value = { ...empty(), recipes };
    connected();
  }
}

let retryTimer: number | undefined;
let delay = 2500;
let restoring = false;
function connected() {
  clearTimeout(retryTimer);
  delay = 2500;
  offline.value = false;
}
function scheduleRetry() {
  clearTimeout(retryTimer);
  if (!navigator.onLine || !offline.value) return;
  retryTimer = window.setTimeout(reconnect, delay);
  delay = Math.min(delay * 2, 60000);
}
export function reconnect() {
  if (!navigator.onLine || restoring || authChange) return;
  void restoreSession();
}
export async function initialize() {
  if (supabase) {
    supabase.auth.onAuthStateChange((event, session) => {
      const uid = session?.user.id ?? "";
      if (event === "INITIAL_SESSION" || authChange || uid === sync.user)
        return;
      setTimeout(() => {
        if (uid === sync.user) return;
        open("");
        void switchUser(uid, session?.user.email).catch(report);
      }, 0);
    });
  }
  watch(offline, scheduleRetry);
  window.addEventListener("online", reconnect);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && offline.value) reconnect();
  });
  await restoreSession();
}
async function restoreSession() {
  restoring = true;
  try {
    if (!navigator.onLine) {
      const cached = offlineIdentity();
      if (cached) return await switchUser(cached.id, cached.email);
    }
    const session = await supabase?.auth.getSession();
    if (session?.error) throw session.error;
    const user = session?.data.session?.user;
    await switchUser(user?.id ?? "", user?.email);
  } catch (e) {
    if (
      e instanceof TypeError ||
      !navigator.onLine ||
      (e instanceof Error && e.name === "AuthRetryableFetchError")
    )
      connectionLost();
    if (!offline.value) report(e);
  } finally {
    restoring = false;
    scheduleRetry();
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

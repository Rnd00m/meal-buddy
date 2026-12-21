import { watch } from "vue";
import type { Card } from "@shared/model";
import { clearCookbook, readCookbook, saveCookbook } from "@/services/offline";
import { offline } from "@/pwa/pwa";
import { client, supabase } from "@/services/supabase";
import { cookbookSync } from "@/services/sync";
import {
  empty,
  state,
  recipeId,
  basketId,
  error,
  open,
  report,
} from "./cookbook";

export const sync = cookbookSync(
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
export type Credentials = { email?: string; name?: string; password?: string };
export async function authenticate(action: string, body: Credentials) {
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

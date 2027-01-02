<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from "vue";
import Toast from "primevue/toast";
import { useScreenWakeLock } from "@/pwa/screenWakeLock";
import ConnectionStatus from "@/pwa/ConnectionStatus.vue";
import ConfirmDialog from "primevue/confirmdialog";
import PageTabs from "@/layout/PageTabs.vue";
import { offline, updateReady, applyUpdate } from "@/pwa/pwa";
import { useNotifications } from "@/composables/useNotifications";
import {
  state,
  error,
  busy,
  pendingAction,
  current,
  dialog,
  open,
} from "@/stores/cookbook";
import {
  familyInvite,
  familyCode,
  previewFamily,
  signupToken,
  takeSignupLink,
} from "@/features/account/invitations";
import { initialize, sync as shareSync } from "@/stores/session";
import RecipeList from "@/features/recipes/RecipeList.vue";
import RecipePage from "@/features/recipes/RecipePage.vue";
import { useRecipePage } from "@/features/recipes/useRecipePage";
import { provideRecipeBook } from "@/features/recipes/useRecipeBook";
useScreenWakeLock();
const { startReplacement } = provideRecipeBook();
const Account = defineAsyncComponent(
  () => import("@/features/account/Account.vue"),
);
const Editor = defineAsyncComponent(
  () => import("@/features/recipes/editor/RecipeEditor.vue"),
);
const Planner = defineAsyncComponent(
  () => import("@/features/planning/Planner.vue"),
);
const notify = useNotifications();
const recipeProgress = computed(() => {
  if (pendingAction.value === "scan") return "Analyse des photos en cours…";
  if (pendingAction.value === "import")
    return current.value
      ? "Import des étapes en cours…"
      : "Import de la recette en cours…";
  if (pendingAction.value === "save")
    return "Enregistrement de la recette en cours…";
  return "";
});
watch(error, (message) => {
  if (message) notify.error(message);
});
const readLocation = useRecipePage();
function account() {
  open(state.value.userId ? "Ma famille" : "Connexion");
}
watch(dialog, (next) => {
  if (!["Inscription", "Connexion", "Ma famille"].includes(next))
    familyInvite.value = undefined;
  if (next !== "Inscription") signupToken.value = "";
});
async function handleInvite() {
  const token = takeSignupLink();
  if (token !== undefined) {
    familyInvite.value = undefined;
    if (!token) return notify.error("Lien d’inscription invalide.");
    if (state.value.userId)
      return notify.warn(
        "Déconnectez-vous puis rouvrez le lien pour créer un autre compte.",
      );
    signupToken.value = token;
    open("Inscription");
    return;
  }
  const hash = location.hash;
  const code = familyCode(hash);
  if (!code && !hash.startsWith("#famille/")) return;
  try {
    const preview = await previewFamily(code);
    if (location.hash !== hash) return;
    history.replaceState(null, "", location.pathname + location.search);
    signupToken.value = "";
    familyInvite.value = preview;
    open(
      state.value.userId
        ? "Ma famille"
        : preview.canSignup
          ? "Inscription"
          : "Connexion",
    );
  } catch (e) {
    if (location.hash === hash) notify.error((e as Error).message);
  }
}

import { importShared } from "@/api/share.api";
const copyToken = ref(location.hash.match(/^#copy\/([\w-]{43})$/)?.[1]);
if (copyToken.value) history.replaceState(null, "", location.pathname);
const copying = ref(false);
async function copyRecipe() {
  if (!copyToken.value) return;
  if (!shareSync.space) return account();
  copying.value = true;
  try {
    await importShared(copyToken.value, shareSync.space);
    await shareSync.update();
    copyToken.value = undefined;
    notify.success("Recette copiée dans le carnet");
  } catch {
    notify.error("Copie impossible. Vérifiez le lien et votre connexion.");
  } finally {
    copying.value = false;
  }
}
import { recovering, client as authClient } from "@/services/supabase";
import { passwordChecks } from "@shared/password";
const password = ref("");
async function resetPassword() {
  if (!passwordChecks(password.value).every((c) => c.met))
    return notify.warn(
      "12 caractères minimum, majuscule, minuscule, chiffre et symbole.",
    );
  const { error } = await authClient().auth.updateUser({
    password: password.value,
  });
  password.value = "";
  if (error) return notify.error("Le mot de passe n’a pas pu être mis à jour.");
  recovering.value = false;
  notify.success("Mot de passe modifié");
}
const ready = ref(false);
async function start() {
  try {
    await initialize();
    readLocation();
    void handleInvite();
  } finally {
    ready.value = true;
  }
}
void start();
window.addEventListener("hashchange", handleInvite);
</script>
<template>
  <div id="app">
    <div v-if="!ready" id="startup" role="status">
      <strong>Meal Buddy</strong>
      <p>Ouverture de votre carnet…</p>
      <div>
        <p>Si le chargement reste bloqué, vérifiez votre connexion.</p>
        <a href="/repair.html">Réparer le chargement</a>
      </div>
    </div>
    <Toast position="bottom-center" :base-z-index="2000" :limit="3" />
    <ConfirmDialog dismissable-mask :draggable="false" />
    <ConnectionStatus />
    <form v-if="recovering" class="stack" @submit.prevent="resetPassword">
      <label
        >Nouveau mot de passe
        <input
          v-model="password"
          type="password"
          autocomplete="new-password"
          required
      /></label>
      <PButton type="submit">Modifier mon mot de passe</PButton>
    </form>
    <div class="row" v-if="ready && copyToken">
      <PButton :disabled="offline || copying" @click="copyRecipe">{{
        state.userId
          ? "Copier la recette partagée"
          : "Se connecter pour copier la recette"
      }}</PButton>
      <PButton variant="text" @click="copyToken = undefined">Annuler</PButton>
    </div>
    <div
      v-if="ready && updateReady && !offline && !dialog"
      class="update-notice"
      role="status"
    >
      Nouvelle version disponible
      <PButton size="small" variant="text" :disabled="busy" @click="applyUpdate"
        >Mettre à jour</PButton
      >
    </div>
    <PageTabs
      v-if="ready"
      :account-label="state.userId ? state.family || state.name : 'Connexion'"
      @account="account"
    >
      <template #detail>
        <RecipePage
          :inert="!!dialog"
          v-if="current"
          :key="current.id"
          :recipe="current"
        />
      </template>
      <RecipeList />
      <template #planner="{ page }"
        ><Planner :page="page" @replace="startReplacement"
      /></template>
    </PageTabs>
    <Modal
      :loading-label="recipeProgress"
      :class="{ 'creation-dialog': dialog === 'Ajouter une recette' }"
      :visible="!!dialog && dialog !== 'Nouveau panier'"
      :header="dialog"
      @update:visible="open('')"
    >
      <Account
        v-if="['Connexion', 'Inscription', 'Ma famille'].includes(dialog)"
      />
      <Editor
        v-else-if="
          ['Ajouter une recette', 'Modifier la recette'].includes(dialog)
        "
      />
    </Modal>
  </div>
</template>
<style scoped>
.update-notice {
  display: flex;
  justify-content: center;
  align-items: center;
  flex-wrap: wrap;
  gap: 0 12px;
  padding: 6px 12px;
  background: var(--orange-soft);
  font-size: 14px;
}
</style>

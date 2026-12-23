<script setup lang="ts">
import { computed, defineAsyncComponent, watch } from "vue";
import Toast from "primevue/toast";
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
  recipeId,
} from "@/stores/cookbook";
import { initialize } from "@/stores/session";
import RecipeList from "@/features/recipes/RecipeList.vue";
import RecipePreview from "@/features/recipes/RecipePreview.vue";
import { provideRecipeBook } from "@/features/recipes/useRecipeBook";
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
// A family member can remove a recipe while its editor is open.
watch(current, (next, old) => {
  if (
    old &&
    !next &&
    ["Recette", "Modifier la recette"].includes(dialog.value)
  ) {
    open("");
    recipeId.value = "";
  }
});
function account() {
  open(state.value.email ? "Ma famille" : "Connexion");
}
function handleInvite() {
  if (/^#[a-f0-9-]{36}$/.test(location.hash)) account();
}
initialize().then(handleInvite);
window.addEventListener("hashchange", handleInvite);
</script>
<template>
  <Toast position="bottom-center" :base-z-index="2000" :limit="3" />
  <ConfirmDialog dismissable-mask :draggable="false" />
  <ConnectionStatus />
  <div
    v-if="updateReady && !offline && !dialog"
    class="update-notice"
    role="status"
  >
    Nouvelle version disponible
    <PButton size="small" variant="text" :disabled="busy" @click="applyUpdate"
      >Mettre à jour</PButton
    >
  </div>
  <PageTabs
    :account-label="state.email ? state.family || state.name : 'Connexion'"
    @account="account"
  >
    <RecipeList />
    <template #planner="{ page }"
      ><Planner :page="page" @replace="startReplacement"
    /></template>
  </PageTabs>
  <Modal
    :loading-label="recipeProgress"
    :class="{ 'creation-dialog': dialog === 'Ajouter une recette' }"
    :visible="!!dialog && dialog !== 'Nouveau panier'"
    :header="dialog === 'Recette' ? current?.title : dialog"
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
    <RecipePreview v-else-if="current" :key="current.id" :recipe="current" />
  </Modal>
</template>
<style scoped>
.update-notice {
  display: flex;
  justify-content: center;
  align-items: center;
  flex-wrap: wrap;
  gap: 0 12px;
  padding: 6px 12px;
  background: var(--p-primary-50);
  font-size: 14px;
}
</style>

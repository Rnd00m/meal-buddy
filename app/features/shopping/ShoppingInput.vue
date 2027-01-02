<script setup lang="ts">
import { computed, ref } from "vue";
import AutoComplete from "primevue/autocomplete";
import { Plus } from "@lucide/vue";
import { basket, state, pendingEdits } from "@/stores/cookbook";
import { queueEdit } from "@/stores/basketQueue";
import { clean, searchText } from "@shared/text";

const value = ref("");
const name = computed(() =>
  value.value.normalize("NFC").trim().replace(/\s+/g, " "),
);
const existing = computed(() => new Set(basket.value.manualItems?.map(clean)));
const duplicate = computed(() => existing.value.has(clean(name.value)));
const suggestions = ref<string[]>([]);
function suggest(query: string) {
  const q = searchText(query);
  const history = [...(state.value.shoppingHistory ?? [])];
  for (const edit of pendingEdits.value)
    if (edit.kind === "renameItem" || (edit.kind === "manualItem" && edit.add))
      history.unshift(edit.name);
  const seen = new Set(existing.value);
  suggestions.value = history
    .filter((item) => {
      if (seen.has(clean(item)) || !searchText(item).includes(q)) return false;
      seen.add(clean(item));
      return true;
    })
    .slice(0, 8);
}
function add() {
  if (!name.value || duplicate.value) return;
  void queueEdit({ kind: "manualItem", name: name.value, add: true });
  value.value = "";
  suggestions.value = [];
}
</script>
<template>
  <form @submit.prevent="add">
    <AutoComplete
      v-model="value"
      aria-label="Article à ajouter"
      placeholder="Café, shampoing…"
      :input-props="{ maxlength: 120 }"
      fluid
      :suggestions="suggestions"
      :delay="80"
      :show-empty-message="false"
      @complete="suggest($event.query)"
    />
    <PButton type="submit" aria-label="Ajouter" :disabled="!name || duplicate">
      <Plus /><span>Ajouter</span>
    </PButton>
  </form>
  <small v-if="duplicate" role="status"
    >Cet article est déjà dans la liste.</small
  >
</template>
<style scoped>
form {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
}
@media (max-width: 760px) {
  form .p-button {
    width: 44px;
    padding-inline: 0;
  }
  form .p-button span {
    display: none;
  }
}
</style>

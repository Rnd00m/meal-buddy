<script setup lang="ts">
import { moveItem } from "@/utils/moveItem";
import { computed, ref, watch } from "vue";
import ProgressBar from "primevue/progressbar";
import Textarea from "primevue/textarea";
import { Copy, Share2 } from "@lucide/vue";
import { shopping } from "@shared/model";
import { useNotifications } from "@/composables/useNotifications";
import { state, basket, tab } from "@/stores/cookbook";
import { shoppingOrder, reorderShopping } from "@/stores/shopping";
import ShoppingList from "./ShoppingList.vue";
import ShoppingInput from "./ShoppingInput.vue";
const notify = useNotifications();
const ingredients = computed(() =>
  basket.value ? shopping(basket.value, state.value.recipes) : [],
);
const orderedKeys = computed(() => {
  const keys = new Set(ingredients.value.map((i) => i.key));
  const saved = shoppingOrder.value.unchecked.filter((key) => keys.delete(key));
  return [...saved, ...keys];
});
const items = computed(() => {
  const byKey = new Map(ingredients.value.map((i) => [i.key, i]));
  const checked = new Set(shoppingOrder.value.checked);
  const keys = [
    ...orderedKeys.value.filter((key) => !checked.has(key)),
    ...checked,
  ];
  return keys
    .filter((key) => byKey.has(key))
    .map((key) => ({ ...byKey.get(key)!, checked: checked.has(key) }));
});
function moveArticle(from: number, to: number) {
  const item = items.value[from];
  const target = items.value[to];
  if (!item || !target || item.checked !== target.checked) return;
  const keys = item.checked ? shoppingOrder.value.checked : orderedKeys.value;
  void reorderShopping(
    moveItem(keys, keys.indexOf(item.key), keys.indexOf(target.key)),
    item.checked,
  );
}
const checkedCount = computed(
  () => items.value.filter((i) => i.checked).length,
);
const remainingOnly = ref(false);
const list = computed(() =>
  items.value
    .filter((i) => !remainingOnly.value || !i.checked)
    .map((i) => i.text)
    .join("\n"),
);
const manualCopy = ref(false);
watch(list, () => {
  manualCopy.value = false;
});
function selectList(event: FocusEvent) {
  if (event.target instanceof HTMLTextAreaElement) event.target.select();
}
const shareable = typeof navigator.share === "function";
async function copyList() {
  try {
    await navigator.clipboard.writeText(list.value);
    manualCopy.value = false;
    notify.success("Liste copiée");
  } catch {
    manualCopy.value = true;
    notify.warn("Sélectionnez et copiez le texte ci-dessous.");
  }
}
async function share() {
  try {
    await navigator.share({ text: list.value });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") return;
    notify.warn("Partage indisponible. Vous pouvez copier la liste.");
  }
}
</script>
<template>
  <ShoppingInput />
  <template v-if="items.length">
    <strong>{{ checkedCount }} / {{ items.length }} articles cochés</strong>
    <ProgressBar
      :value="Math.round((100 * checkedCount) / items.length)"
      :show-value="false"
      aria-label="Progression des courses"
      style="height: 8px"
    />
    <ShoppingList :items="items" @move="moveArticle" />
    <label v-if="checkedCount" class="remaining">
      <input type="checkbox" v-model="remainingOnly" />
      Exporter uniquement les articles non cochés
    </label>
    <PButton :disabled="!list" @click="copyList"
      ><Copy />Copier la liste</PButton
    >
    <Textarea
      v-if="manualCopy"
      readonly
      :model-value="list"
      aria-label="Liste à copier"
      rows="6"
      @focus="selectList"
    />
    <PButton v-if="shareable" variant="text" :disabled="!list" @click="share"
      ><Share2 />Partager la liste…</PButton
    >
  </template>
  <PButton variant="text" v-else @click="tab = 'Paniers'">
    Ajoutez des repas dans votre panier
  </PButton>
</template>
<style scoped>
.remaining {
  flex-direction: row;
  align-items: center;
  cursor: pointer;
}
.remaining input {
  width: 18px;
  height: 18px;
  accent-color: var(--orange);
}
</style>

<script setup lang="ts">
import { moveItem } from "@/utils/moveItem";
import { computed, ref } from "vue";
import ProgressBar from "primevue/progressbar";
import Textarea from "primevue/textarea";
import { Share2 } from "@lucide/vue";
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
const list = computed(() =>
  items.value.map((i) => (i.checked ? "☑ " : "☐ ") + i.text).join("\n"),
);
const manual = ref(false);
const shareable = !!navigator.share;
async function share(keep = false) {
  try {
    if (!keep) {
      await navigator.share({ title: basket.value.title, text: list.value });
      return;
    }
    await navigator.clipboard.writeText(list.value);
    notify.success("Liste de courses copiée");
    manual.value = true;
  } catch (e) {
    if (keep) {
      manual.value = true;
      notify.warn("Copiez le texte ci-dessous manuellement.");
    } else if (!(e instanceof DOMException && e.name === "AbortError")) {
      notify.error("Impossible de partager la liste.");
    }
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
    <PButton v-if="shareable" @click="share()"
      ><Share2 />Partager vers Keep…</PButton
    >
    <PButton variant="text" @click="share(true)"
      >Copier pour Google Keep</PButton
    >
    <template v-if="manual">
      <Textarea readonly :model-value="list" rows="6"></Textarea
      ><a target="_blank" rel="noopener" href="https://keep.google.com/"
        >Ouvrir Google Keep et coller dans une note ↗</a
      ></template
    >
  </template>
  <PButton variant="text" v-else @click="tab = 'Paniers'">
    Ajoutez des repas dans votre panier
  </PButton>
</template>

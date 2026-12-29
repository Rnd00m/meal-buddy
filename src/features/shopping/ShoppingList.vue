<script setup lang="ts">
import Checkbox from "primevue/checkbox";
import { X } from "@lucide/vue";
import ManualItemName from "./ManualItemName.vue";
import { queueEdit } from "@/stores/basketQueue";
import type { ShoppingItem } from "@shared/model";
import { setChecked } from "@/stores/shopping";
import ReorderList from "@/components/ReorderList.vue";

defineProps<{ items: (ShoppingItem & { checked: boolean })[] }>();
const emit = defineEmits<{ move: [from: number, to: number] }>();
</script>
<template>
  <ReorderList
    class="shopping-list"
    allow-offline
    aria-label="Articles"
    :items="items"
    :item-key="(item) => item.key"
    :item-label="(item) => item.text"
    :group="(item) => item.checked"
    @move="(from, to) => emit('move', from, to)"
    v-slot="{ item }"
  >
    <component :is="item.manualName ? 'div' : 'label'" class="article">
      <Checkbox
        binary
        :aria-label="item.text"
        :model-value="item.checked"
        @update:model-value="setChecked(item.key, $event)"
      />
      <ManualItemName
        v-if="item.manualName"
        :original="item.manualName"
        :text="item.text"
        :class="{ checked: item.checked }"
      />
      <span v-else :class="{ checked: item.checked }">{{ item.text }}</span>
    </component>
    <PButton
      v-if="item.manualName"
      @mousedown.prevent
      variant="text"
      :aria-label="'Retirer ' + item.text"
      @click="
        queueEdit({ kind: 'manualItem', name: item.manualName, add: false })
      "
      ><X
    /></PButton>
  </ReorderList>
</template>
<style scoped>
.shopping-list :deep(.drag-handle) {
  margin-inline: -8px;
}
.article {
  min-width: 0;
  font-size: 14px;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 12px;
  flex: 1;
  flex-direction: row;
  min-height: 52px;
  padding-block: 10px;
  cursor: pointer;
  overflow-wrap: anywhere;
  line-height: 1.45;
}
.checked {
  text-decoration: line-through;
  color: var(--p-text-muted-color);
}
</style>

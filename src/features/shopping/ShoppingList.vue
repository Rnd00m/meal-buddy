<script setup lang="ts">
import Checkbox from "primevue/checkbox";
import { offline } from "@/pwa/pwa";
import { setChecked } from "@/stores/shopping";
import ReorderList from "@/components/ReorderList.vue";

defineProps<{ items: { key: string; text: string; checked: boolean }[] }>();
const emit = defineEmits<{ move: [from: number, to: number] }>();
</script>
<template>
  <ReorderList
    class="shopping-list"
    aria-label="Articles"
    :items="items"
    :item-key="(item) => item.key"
    :item-label="(item) => item.text"
    :group="(item) => item.checked"
    @move="(from, to) => emit('move', from, to)"
    v-slot="{ item }"
  >
    <label>
      <Checkbox
        binary
        :disabled="offline"
        :model-value="item.checked"
        @update:model-value="setChecked(item.key, $event)"
      />
      <span :class="{ checked: item.checked }">{{ item.text }}</span>
    </label>
  </ReorderList>
</template>
<style scoped>
label {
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

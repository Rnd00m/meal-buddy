<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from "vue";
import Sortable from "sortablejs";
import Checkbox from "primevue/checkbox";
import { GripVertical } from "@lucide/vue";
import { offline } from "./pwa";
import { setChecked } from "./store";

const props = defineProps<{
  items: { key: string; text: string; checked: boolean }[];
}>();
const emit = defineEmits<{ move: [from: number, to: number] }>();
const list = ref<HTMLUListElement>();
let sortable: Sortable | undefined;

function move(from: number, to: number) {
  if (
    offline.value ||
    from === to ||
    props.items[from]?.checked !== props.items[to]?.checked
  )
    return;
  emit("move", from, to);
}

onMounted(() => {
  sortable = Sortable.create(list.value!, {
    handle: ".drag-handle",
    animation: 150,
    ghostClass: "moving",
    onMove: ({ dragged, related }) =>
      !offline.value && dragged.dataset.checked === related.dataset.checked,
    onEnd: ({ item, from, oldIndex, newIndex }) => {
      if (
        oldIndex === undefined ||
        newIndex === undefined ||
        oldIndex === newIndex
      )
        return;
      // Restore the original DOM order so Vue can reconcile its keyed children.
      item.remove();
      from.insertBefore(item, from.children[oldIndex] ?? null);
      move(oldIndex, newIndex);
    },
  });
});
onBeforeUnmount(() => sortable?.destroy());
</script>
<template>
  <ul ref="list" class="shopping-list" aria-label="Articles">
    <li
      v-for="(item, index) in items"
      :key="item.key"
      :data-checked="item.checked"
    >
      <label>
        <Checkbox
          binary
          :disabled="offline"
          :model-value="item.checked"
          @update:model-value="setChecked(item.key, $event)"
        />
        <span>{{ item.text }}</span>
      </label>
      <PButton
        unstyled
        type="button"
        class="drag-handle"
        :disabled="offline"
        :aria-label="'Déplacer ' + item.text"
        aria-keyshortcuts="ArrowUp ArrowDown"
        title="Glisser ou utiliser les flèches haut et bas"
        @keydown.up.prevent="move(index, index - 1)"
        @keydown.down.prevent="move(index, index + 1)"
      >
        <GripVertical />
      </PButton>
    </li>
  </ul>
</template>
<style scoped>
.shopping-list {
  list-style: none;
  margin: 0;
  padding: 0;
}
li,
label {
  display: flex;
  align-items: center;
  gap: 12px;
}
li {
  border-bottom: 1px solid var(--line);
}
label {
  flex: 1;
  flex-direction: row;
  min-height: 52px;
  padding-block: 10px;
  cursor: pointer;
  overflow-wrap: anywhere;
  line-height: 1.45;
}
li[data-checked="true"] span {
  text-decoration: line-through;
  color: var(--p-text-muted-color);
}
.drag-handle {
  width: 44px;
  height: 44px;
  touch-action: none;
  cursor: grab;
  color: var(--p-text-muted-color);
}
.drag-handle:active {
  cursor: grabbing;
}
.moving {
  background: var(--p-primary-50);
  opacity: 0.55;
}
</style>

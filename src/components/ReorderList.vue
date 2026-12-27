<script setup lang="ts" generic="T">
import { onMounted, onBeforeUnmount, ref } from "vue";
import Sortable from "sortablejs";
import { GripVertical } from "@lucide/vue";
import { offline } from "@/pwa/pwa";

const props = defineProps<{
  items: T[];
  itemKey: (item: T) => string;
  itemLabel: (item: T, index: number) => string;
  group?: (item: T) => boolean;
  disabled?: boolean;
  allowOffline?: boolean;
}>();
defineSlots<{ default(props: { item: T; index: number }): unknown }>();
const emit = defineEmits<{ move: [from: number, to: number] }>();
const list = ref<HTMLUListElement>();
let sortable: Sortable | undefined;

function move(from: number, to: number) {
  if (
    (offline.value && !props.allowOffline) ||
    props.disabled ||
    to < 0 ||
    to >= props.items.length ||
    from === to ||
    props.group?.(props.items[from]) !== props.group?.(props.items[to])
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
      (!offline.value || props.allowOffline === true) &&
      !props.disabled &&
      dragged.dataset.group === related.dataset.group,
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
  <ul ref="list" class="reorder-list">
    <li
      v-for="(item, index) in items"
      :key="itemKey(item)"
      :data-group="group?.(item)"
    >
      <slot :item="item" :index="index" />
      <PButton
        unstyled
        type="button"
        class="drag-handle"
        :disabled="(offline && !allowOffline) || disabled || items.length < 2"
        :aria-label="'Déplacer ' + itemLabel(item, index)"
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
.reorder-list {
  list-style: none;
  margin: 0;
  padding: 0;
}
li {
  display: flex;
  align-items: center;
  gap: var(--reorder-gap, 12px);
  padding-block: var(--reorder-padding, 0);
  border-bottom: 1px solid var(--line);
}
.drag-handle {
  flex: none;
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
  background: var(--orange-soft);
  opacity: 0.55;
}
</style>

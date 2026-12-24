<script setup lang="ts">
import Badge from "primevue/badge";
import type { RecipeTag } from "@shared/model";
defineProps<{ tag: RecipeTag; compact?: boolean; selected?: boolean }>();
</script>

<template>
  <Badge
    class="tag-badge"
    :class="[compact ? 'compact' : 'filter-pill', { selected }]"
    :style="{ '--tag-color': tag.color }"
  >
    <span class="tag-dot"></span>{{ tag.name }}<slot />
  </Badge>
</template>

<style scoped>
.tag-badge.p-badge {
  height: auto;
  max-width: 100%;
  white-space: normal;
  overflow-wrap: anywhere;
}
.tag-badge.compact {
  padding: 4px 10px;
  font-size: 14px;
  line-height: 1.3;
  border-radius: 20px;
  gap: 6px;
}
.tag-badge.compact,
.tag-badge.selected {
  background: color-mix(
    in srgb,
    var(--tag-color) 15%,
    var(--p-content-background)
  );
  color: light-dark(#172f30, #f3f8f6);
  border: 1px solid color-mix(in srgb, var(--tag-color) 55%, var(--line));
}
.tag-dot {
  flex: none;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--tag-color);
  box-shadow: inset 0 0 0 1px #0002;
}
</style>

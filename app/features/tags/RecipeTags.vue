<script setup lang="ts">
import TagBadge from "./TagBadge.vue";
import { computed } from "vue";
import { state } from "@/stores/cookbook";

const props = defineProps<{ ids?: string[]; compact?: boolean }>();
const tags = computed(() =>
  state.value.tags.filter((tag) => props.ids?.includes(tag.id)),
);
</script>

<template>
  <div v-if="tags.length" class="recipe-tags">
    <TagBadge
      v-for="tag in tags"
      :key="tag.id"
      :tag="tag"
      :compact="compact"
      :selected="!compact"
    >
      <slot :tag="tag" />
    </TagBadge>
  </div>
</template>

<style>
.recipe-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}
.info .recipe-tags {
  margin-bottom: 12px;
}
</style>

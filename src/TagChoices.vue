<script setup lang="ts">
import type { RecipeTag } from "../shared/model";
import TagBadge from "./TagBadge.vue";

defineProps<{ tags: RecipeTag[] }>();
const selected = defineModel<string[]>({ required: true });
function toggle(id: string) {
  selected.value = selected.value.includes(id)
    ? selected.value.filter((value) => value !== id)
    : [...selected.value, id];
}
</script>

<template>
  <PButton
    v-for="tag in tags"
    :key="tag.id"
    unstyled
    type="button"
    class="tag-choice"
    :aria-pressed="selected.includes(tag.id)"
    @click="toggle(tag.id)"
  >
    <TagBadge :tag="tag" :selected="selected.includes(tag.id)" />
  </PButton>
</template>

<style scoped>
.tag-choice {
  flex: none;
  max-width: 100%;
  border-radius: 40px;
}
</style>

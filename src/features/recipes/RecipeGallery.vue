<script setup lang="ts">
import { computed, ref, watch } from "vue";
import Galleria from "primevue/galleria";
import { recipePhotos, type Recipe } from "@shared/model";
import RecipeImage from "./RecipeImage.vue";

const props = defineProps<{ recipe: Recipe }>();
const images = computed(() => recipePhotos(props.recipe));
const index = ref(0);
watch(images, (next, previous) => {
  if (next[0] !== previous[0] || index.value >= next.length) index.value = 0;
});
</script>

<template>
  <RecipeImage v-if="images.length === 1" class="cover" :image="images[0]" />
  <Galleria
    v-else
    v-model:active-index="index"
    :value="images"
    :show-thumbnails="false"
    :show-item-navigators="true"
    circular
    aria-label="Photos de la recette"
  >
    <template #item="{ item }">
      <RecipeImage class="cover" :image="item" />
    </template>
    <template #caption>
      <span aria-live="polite"
        >Photo {{ index + 1 }} sur {{ images.length }}</span
      >
    </template>
  </Galleria>
</template>
<style scoped>
:deep(.p-galleria-caption) {
  padding: 6px 12px;
  font-size: 14px;
  text-align: center;
}
:deep(.p-galleria-nav-button) {
  background: #0007;
  border-radius: 50%;
}
</style>

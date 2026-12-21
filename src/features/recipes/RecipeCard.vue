<script setup lang="ts">
import {
  ArrowLeftRight,
  ShoppingBasket,
  Heart,
  Plus,
  ChefHat,
} from "@lucide/vue";
import { authorized, open, recipeId, busy } from "@/stores/cookbook";
import { send } from "@/stores/actions";
import type { Card } from "@shared/model";
import ServingPicker from "@/components/ServingPicker.vue";
import RecipeTags from "@/features/tags/RecipeTags.vue";
import RecipeImage from "./RecipeImage.vue";
import RecipeDuration from "./RecipeDuration.vue";
import { useRecipeBook } from "./useRecipeBook";
const props = defineProps<{ recipe: Card }>();
const {
  filters: { favorite },
  basketRecipes,
  selectedCount,
  servings,
  basketAction,
  addToBasket,
  replacement,
} = useRecipeBook();
function show() {
  recipeId.value = props.recipe.id;
  open("Recette");
}
</script>
<template>
  <article>
    <PButton
      unstyled
      class="picture"
      :aria-label="recipe.title"
      @click="show()"
    >
      <ChefHat /><RecipeImage v-if="recipe.image" :image="recipe.image" />
    </PButton>
    <PButton
      unstyled
      class="like"
      :aria-pressed="favorite(recipe)"
      :aria-label="'Favori ' + recipe.title"
      @click="authorized() && send('favorite', { id: recipe.id })"
    >
      <Heart />
    </PButton>
    <div class="info">
      <small>{{ recipe.category }}</small><PButton
        unstyled
        class="title"
        @click="show()"
      >
        {{ recipe.title }}
      </PButton>
      <RecipeTags compact :ids="recipe.tagIds" />
      <div class="meta">
        <RecipeDuration :minutes="recipe.minutes" />
        <ServingPicker
          :model-value="selectedCount(recipe)"
          :disabled="basketRecipes.has(recipe.id)"
          @update:model-value="servings[recipe.id] = $event"
        />
        <PButton
          unstyled
          :disabled="busy || basketRecipes.has(recipe.id)"
          :aria-label="basketAction(recipe)"
          :title="basketAction(recipe)"
          @click="addToBasket(recipe.id, selectedCount(recipe))"
        >
          <ShoppingBasket v-if="basketRecipes.has(recipe.id)" />
          <ArrowLeftRight v-else-if="replacement" />
          <Plus v-else />
        </PButton>
      </div>
    </div>
  </article>
</template>

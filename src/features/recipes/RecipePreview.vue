<script setup lang="ts">
import { offline } from "@/pwa/pwa";
import { ref } from "vue";
import { Pencil, Trash2 } from "@lucide/vue";
import { useDeleteConfirmation } from "@/composables/useDeleteConfirmation";
import { splitSteps } from "@shared/steps";
import { displayUnit } from "@shared/ingredients";
import { amount, scale, type Card } from "@shared/model";
import { cleanDescription } from "./description";
import RecipeGallery from "./RecipeGallery.vue";
import RecipeDuration from "./RecipeDuration.vue";
import ServingPicker from "@/components/ServingPicker.vue";
import RecipeTags from "@/features/tags/RecipeTags.vue";
import TagPicker from "@/features/tags/TagPicker.vue";
import { open, busy, state, recipeId } from "@/stores/cookbook";
import { send } from "@/stores/actions";
import { useNotifications } from "@/composables/useNotifications";
import { useRecipeBook } from "./useRecipeBook";
const props = defineProps<{ recipe: Card }>();
const { servings, basketRecipes, selectedCount, basketAction, addToBasket } =
  useRecipeBook();
const count = ref(selectedCount(props.recipe));
const notify = useNotifications();
const confirmDelete = useDeleteConfirmation();
function confirmRecipeDeletion(recipe: Card) {
  const affected = state.value.baskets.filter((b) =>
    b.meals.some((m) => m.recipeId === recipe.id),
  );
  const scope = state.value.family ? " pour toute la famille" : "";
  const impact = affected.length
    ? ` La recette sera retirée des paniers suivants et leurs listes de courses seront recalculées. ${affected.map((b) => b.title).join(" · ")}`
    : "";
  confirmDelete({
    header: "Supprimer la recette ?",
    message: `« ${recipe.title} » sera définitivement supprimée du carnet${scope}.${impact}`,
    accept: () =>
      send("deleteRecipe", { id: recipe.id }, () => {
        delete servings.value[recipe.id];
        open("");
        recipeId.value = "";
        notify.success("Recette supprimée · " + recipe.title);
      }),
  });
}
</script>
<template>
  <div class="stack">
    <RecipeGallery v-if="recipe.image" :key="recipe.id" :recipe="recipe" />
    <div class="row spread">
      <RecipeDuration :minutes="recipe.minutes" />
      <ServingPicker v-model="count" />
    </div>
    <TagPicker
      v-if="state.email && !offline"
      :key="recipe.id"
      :preview="recipe"
    />
    <RecipeTags v-if="offline" :ids="recipe.tagIds" />
    <small v-if="recipe.fans.length"
      >En favori chez {{ recipe.fans.join(", ") }}</small
    >
    <div
      v-if="recipe.description && recipe.descriptionHtml"
      class="recipe-description"
      v-html="cleanDescription(recipe.descriptionHtml)"
    />
    <p v-else-if="recipe.description" class="recipe-description">
      {{ recipe.description }}
    </p>
    <h3>Ingrédients</h3>
    <div v-for="(i, n) in scale(recipe, count)" :key="n">
      <b>{{ amount(i.qty) }} {{ displayUnit(i.unit, i.qty) }}</b> {{ i.name }}
    </div>
    <h3 v-if="recipe.steps">Préparation</h3>
    <ol v-if="recipe.steps" class="preparation">
      <li v-for="(step, index) in splitSteps(recipe.steps)" :key="index">
        {{ step }}
      </li>
    </ol>
    <PButton
      :disabled="busy || basketRecipes.has(recipe.id)"
      @click="addToBasket(recipe.id, count)"
      >{{ basketAction(recipe) }}</PButton
    >
    <PButton
      unstyled
      v-if="state.email && !offline"
      @click="open('Modifier la recette')"
    >
      <Pencil />Modifier la recette
    </PButton>
    <PButton
      v-if="state.email && !offline"
      severity="danger"
      variant="text"
      :disabled="busy"
      @click="confirmRecipeDeletion(recipe)"
    >
      <Trash2 />Supprimer la recette
    </PButton>
  </div>
</template>
<style scoped>
.preparation {
  display: grid;
  gap: 1rem;
  margin: 0;
  padding-left: 1.65rem;
}
.preparation li {
  padding-left: 0.4rem;
  white-space: pre-line;
  line-height: 1.6;
}
.preparation li::marker {
  font-weight: 700;
  color: var(--orange);
}
</style>

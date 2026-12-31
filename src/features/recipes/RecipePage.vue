<script setup lang="ts">
import Sharing from "./Sharing.vue";
import ThemePicker from "@/components/ThemePicker.vue";
import { formatDuration } from "@shared/durations";
import ScreenWakeSetting from "@/pwa/ScreenWakeSetting.vue";
import { offline } from "@/pwa/pwa";
import { ref, onMounted } from "vue";
import { backToCookbook } from "./useRecipePage";
import { ArrowLeft, Pencil, X, ChefHat, CookingPot } from "@lucide/vue";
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
const heading = ref<HTMLElement>();
onMounted(() => heading.value?.focus({ preventScroll: true }));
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
  <main class="recipe-page">
    <header>
      <div class="row spread">
        <PButton variant="text" @click="backToCookbook"
          ><ArrowLeft />Retour</PButton
        >
        <div class="row">
          <RecipeDuration :minutes="recipe.minutes" />
          <ScreenWakeSetting compact />
          <div class="mobile-theme"><ThemePicker /></div>
        </div>
      </div>
    </header>
    <div class="stack content">
      <h1 ref="heading" tabindex="-1">{{ recipe.title }}</h1>
      <Sharing
        v-if="state.userId && !offline"
        :key="recipe.id"
        :id="recipe.id"
      />
      <dl
        class="timings"
        v-if="recipe.prepMinutes != null || recipe.cookMinutes != null"
      >
        <div>
          <dt><ChefHat aria-hidden="true" />Préparation</dt>
          <dd>
            {{
              recipe.prepMinutes == null
                ? "Non précisée"
                : formatDuration(recipe.prepMinutes)
            }}
          </dd>
        </div>
        <div>
          <dt><CookingPot aria-hidden="true" />Cuisson</dt>
          <dd>
            {{
              recipe.cookMinutes == null
                ? "Non précisée"
                : recipe.cookMinutes === 0
                  ? "Sans cuisson"
                  : formatDuration(recipe.cookMinutes)
            }}
          </dd>
        </div>
      </dl>
      <RecipeGallery v-if="recipe.image" :key="recipe.id" :recipe="recipe" />
      <TagPicker
        v-if="state.userId && !offline"
        :key="recipe.id"
        :preview="recipe"
      />
      <RecipeTags v-if="offline" :ids="recipe.tagIds" />
      <div
        v-if="recipe.description && recipe.descriptionHtml"
        class="recipe-description"
        v-html="cleanDescription(recipe.descriptionHtml)"
      />
      <p v-else-if="recipe.description" class="recipe-description">
        {{ recipe.description }}
      </p>
      <div class="instructions">
        <section>
          <div class="row spread">
            <h2>Ingrédients</h2>
            <ServingPicker v-model="count" />
          </div>
          <ul class="ingredients">
            <li v-for="(i, n) in scale(recipe, count)" :key="n">
              <b>{{ amount(i.qty) }} {{ displayUnit(i.unit, i.qty) }}</b>
              {{ i.name }}
            </li>
          </ul>
        </section>
        <section v-if="recipe.steps">
          <h2>Préparation</h2>
          <ol class="preparation">
            <li v-for="(step, index) in splitSteps(recipe.steps)" :key="index">
              {{ step }}
            </li>
          </ol>
        </section>
      </div>
      <PButton
        :disabled="busy || basketRecipes.has(recipe.id)"
        @click="addToBasket(recipe.id, count)"
        >{{ basketAction(recipe) }}</PButton
      >
      <PButton
        unstyled
        v-if="state.userId && !offline"
        @click="open('Modifier la recette')"
      >
        <Pencil />Modifier la recette
      </PButton>
      <PButton
        v-if="state.userId && !offline"
        severity="danger"
        variant="text"
        :disabled="busy"
        @click="confirmRecipeDeletion(recipe)"
      >
        <X />Supprimer la recette
      </PButton>
    </div>
  </main>
</template>
<style scoped>
.mobile-theme {
  display: none;
}
@media (width <= 760px) {
  .mobile-theme {
    display: flex;
  }
  .recipe-page header .row {
    gap: 4px;
    flex-wrap: nowrap;
  }
  .recipe-page header .duration {
    margin-inline-end: 6px;
    white-space: nowrap;
  }
}
.recipe-page {
  --gutter: clamp(16px, 4.5vw, 24px);
  overflow-wrap: anywhere;
}
.recipe-page header {
  position: sticky;
  top: var(--menu-offset);
  z-index: 1;
}
header > .row,
.content {
  max-width: 920px;
  margin-inline: auto;
  padding: var(--gutter);
}
header > .row {
  padding-block: 6px;
}
header > .row > .p-button {
  margin-left: -12px;
}
.content > h1 {
  font-size: clamp(30px, 5vw, 44px);
  line-height: 1.12;
  letter-spacing: -1px;
  outline: none;
}
.timings {
  display: flex;
  margin: 0;
  gap: clamp(16px, 5vw, 36px);
}
.timings dt {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--p-text-muted-color);
  font-size: 14px;
}
.timings dd {
  margin: 4px 0 0 25px;
  font-weight: 700;
}
.content :deep(.cover) {
  max-height: 46vh;
}
.instructions {
  display: grid;
  gap: 24px;
  margin-block: 4px 12px;
}
@media (min-width: 761px) {
  .instructions:has(section + section) {
    grid-template-columns: minmax(320px, 2fr) minmax(0, 3fr);
    gap: 36px;
  }
}
section {
  min-width: 0;
}
h2 {
  margin: 0;
  font: 600 24px/1.25 Fraunces;
  letter-spacing: -0.6px;
}
.ingredients {
  list-style: none;
  margin: 6px 0 0;
  padding: 0;
}
.ingredients li {
  padding: 10px 0;
  border-bottom: 1px solid var(--line);
  line-height: 1.5;
}
h2 + .preparation {
  margin-top: 16px;
}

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

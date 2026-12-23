<script setup lang="ts">
import { showRecipe } from "@/features/recipes/useRecipePage";
import { offline } from "@/pwa/pwa";
import ShoppingPanel from "@/features/shopping/ShoppingPanel.vue";
import { useDeleteConfirmation } from "@/composables/useDeleteConfirmation";
import { useNotifications } from "@/composables/useNotifications";
import InputText from "primevue/inputtext";
import Select from "primevue/select";
import { computed, ref } from "vue";
import {
  Plus,
  Trash2,
  ShoppingBasket,
  ShoppingCart,
  ArrowLeftRight,
} from "@lucide/vue";
import {
  state,
  basket,
  basketId,
  tab,
  dialog,
  open,
  authorized,
  busy,
} from "@/stores/cookbook";
import { send } from "@/stores/actions";
import type { Meal, Basket, Recipe } from "@shared/model";
import ServingPicker from "@/components/ServingPicker.vue";
import { menuTitle } from "./menu";

defineProps<{ page: string }>();
const title = ref("");
const defaultServings = ref<number>();
const confirmDelete = useDeleteConfirmation();
const notify = useNotifications();
function confirmDeletion(target: Basket) {
  const title = basketLabel(target);
  confirmDelete({
    header: "Supprimer le panier ?",
    message: `Le panier « ${title} », ses repas et sa liste de courses seront définitivement supprimés${state.value.family ? " pour toute la famille" : ""}. Les recettes resteront dans le carnet.`,
    accept: () =>
      send("deleteBasket", { basket: target.id }, () => {
        basketId.value = state.value.baskets[0]?.id ?? "";
        notify.success("Panier supprimé · " + title);
      }),
  });
}
const emit = defineEmits<{ replace: [meal: Meal] }>();
function ingredientSummary(recipe: Recipe) {
  const names = [...new Set(recipe.ingredients.map(({ name }) => name.trim()))];
  const main = names.filter((name) => !/^(sel|poivre|eau)$/i.test(name));
  return (main.length ? main : names).slice(0, 3).join(" · ");
}
const meals = computed(() => {
  const recipes = new Map(
    state.value.recipes.map((recipe) => [recipe.id, recipe]),
  );
  return (
    basket.value?.meals.map((meal) => ({
      meal,
      recipe: recipes.get(meal.recipeId),
    })) ?? []
  );
});
function updateServings(meal: Meal, count: number) {
  send("meal", { ...meal, basket: basket.value.id, count });
}
function create() {
  if (!authorized()) return;
  defaultServings.value = undefined;
  title.value = menuTitle();
  open("Nouveau panier");
}
function saved(result: { basketId: string }) {
  notify.success("Panier créé · " + title.value);
  basketId.value = result.basketId;
  tab.value = "Paniers";
  open("");
}
function basketLabel(b: Basket) {
  return b.start && b.end
    ? b.title + " · " + date(b.start) + " au " + date(b.end)
    : b.title;
}
function date(d: string) {
  return new Date(d + "T12:00").toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
  });
}
</script>
<template>
  <section>
    <div class="row spread intro">
      <h1>{{ page === "Paniers" ? "Mes paniers" : "Liste de courses" }}</h1>
      <PButton
        v-if="state.email && !offline"
        class="page-add"
        aria-label="Nouveau panier"
        @click="create"
        ><Plus /><span>Nouveau panier</span></PButton
      >
    </div>
    <div v-if="!state.email" class="empty">
      <ShoppingBasket v-if="page === 'Paniers'" />
      <ShoppingCart v-else />
      <p>
        Créez un compte ou connectez-vous pour
        {{
          page === "Paniers"
            ? "planifier vos repas."
            : "retrouver vos listes de courses."
        }}
      </p>
      <PButton @click="open('Inscription')">Créer un compte</PButton>
      <PButton variant="text" @click="open('Connexion')">Se connecter</PButton>
    </div>
    <div v-else-if="!basket" class="empty">
      <ShoppingBasket />
      <h3>Préparez vos prochains repas</h3>
      <p>
        Créez un panier et ajoutez vos recettes. Votre liste de courses se
        remplira automatiquement.
      </p>
    </div>
    <div v-else class="panel stack">
      <Select
        aria-label="Panier"
        :model-value="basket.id"
        :options="state.baskets"
        :option-label="basketLabel"
        option-value="id"
        @update:model-value="basketId = $event"
      />
      <template v-if="page === 'Paniers'">
        <div v-for="{ meal: m, recipe } in meals" :key="m.id" class="line meal">
          <div class="meal-info">
            <small v-if="m.date || m.slot">
              {{ [m.date && date(m.date), m.slot].filter(Boolean).join(" · ") }}
            </small>
            <h3>
              <PButton
                unstyled
                v-if="recipe"
                class="meal-title"
                @click="showRecipe(recipe.id)"
                >{{ recipe.title }}</PButton
              >
            </h3>
            <p v-if="recipe" class="meal-ingredients">
              {{ ingredientSummary(recipe) }}
            </p>
          </div>
          <ServingPicker
            :model-value="m.count"
            :disabled="busy"
            @update:model-value="updateServings(m, $event)"
          />
          <div class="meal-actions">
            <PButton
              variant="text"
              :disabled="busy"
              @click="emit('replace', m)"
            >
              <ArrowLeftRight />Remplacer</PButton
            ><PButton
              variant="text"
              aria-label="Retirer"
              :disabled="busy"
              @click="send('remove', { basket: basket.id, id: m.id })"
            >
              <Trash2 />
            </PButton>
          </div>
        </div>
        <PButton variant="text" @click="tab = 'Recettes'"
          ><Plus />Ajouter un repas</PButton
        >
        <PButton @click="tab = 'Courses'">Voir la liste de courses</PButton>
        <PButton
          variant="text"
          severity="danger"
          :disabled="busy || offline"
          @click="confirmDeletion(basket)"
        >
          <Trash2 />Supprimer le panier
        </PButton>
      </template>
      <ShoppingPanel v-else :key="basket.id" />
    </div>
  </section>
  <Modal
    class="creation-dialog"
    :visible="dialog === 'Nouveau panier'"
    header="Nouveau panier"
    @update:visible="open('')"
  >
    <form @submit.prevent="send('basket', { title, defaultServings }, saved)">
      <label
        >Nom du panier<InputText v-model.trim="title" required maxlength="200"
      /></label>
      <div class="stack">
        <strong>Nombre de parts par défaut (facultatif)</strong>
        <div class="row spread" v-if="defaultServings !== undefined">
          <ServingPicker v-model="defaultServings" />
          <PButton
            variant="text"
            type="button"
            @click="defaultServings = undefined"
          >
            Utiliser les parts de chaque recette
          </PButton>
        </div>
        <div class="row spread" v-else>
          <span>Selon la recette</span>
          <PButton variant="text" type="button" @click="defaultServings = 2">
            <Plus />Définir les parts
          </PButton>
        </div>
      </div>
      <PButton type="submit">Créer le panier</PButton>
    </form></Modal
  >
</template>

<style scoped>
.meal-title {
  text-align: left;
  font: inherit;
}
</style>

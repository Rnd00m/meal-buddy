<script setup lang="ts">
import { offline } from "@/pwa/pwa";
import { computed, nextTick, ref, watch } from "vue";
import { BookOpen, Plus, Search } from "@lucide/vue";
import InputText from "primevue/inputtext";
import IconField from "primevue/iconfield";
import InputIcon from "primevue/inputicon";
import TagChoices from "@/features/tags/TagChoices.vue";
import TagPicker from "@/features/tags/TagPicker.vue";
import {
  state,
  open,
  authorized,
  busy,
  basket,
  tab,
  recipeId,
} from "@/stores/cookbook";
import RecipeCard from "./RecipeCard.vue";
import { filters } from "./useRecipeFilters";
import { useRecipeBook } from "./useRecipeBook";
const {
  replacement,
  original,
  filters: {
    list,
    search,
    filter,
    selectedTags,
    activeFilter,
    toggleFilter,
    resetFilters,
  },
} = useRecipeBook();
const recipeCount = computed(() => {
  const count = list.value.length;
  const total = state.value.recipes.length;
  const label = count + (count > 1 ? " recettes" : " recette");
  if (
    filter.value ||
    selectedTags.value.length ||
    search.value.trim() ||
    replacement.value
  )
    return label + " sur " + total;
  return state.value.userId
    ? label + " dans votre carnet"
    : "Découvrez les recettes et créez votre carnet en famille.";
});
// Keep the full filtered cookbook available for basket and offline lookups.
const batchSize = 24;
const limit = ref(batchSize);
const visibleRecipes = computed(() => list.value.slice(0, limit.value));
const sentinel = ref<HTMLElement>();
watch(sentinel, (target, _, cleanup) => {
  if (!target) return;
  if (!("IntersectionObserver" in window)) {
    limit.value = Infinity;
    return;
  }
  const observer = new IntersectionObserver(
    ([entry]) => {
      if (entry.isIntersecting && target === sentinel.value)
        limit.value += batchSize;
    },
    { rootMargin: "0px 0px 600px" },
  );
  observer.observe(target);
  cleanup(() => observer.disconnect());
});

const results = ref<HTMLElement>();
const keepSearchPinned = ref(false);
watch(results, () => {
  keepSearchPinned.value = false;
});
watch(
  [search, filter, selectedTags, replacement, () => state.value.userId],
  async () => {
    limit.value = batchSize;
    const panel = results.value;
    // Only restore an already pinned search. The list can shrink during patching.
    if (!panel) return;
    const offset = parseFloat(getComputedStyle(panel).scrollMarginTop);
    keepSearchPinned.value = panel.getBoundingClientRect().top <= offset + 1;
    if (!keepSearchPinned.value) return;
    await nextTick();
    if (results.value !== panel) return;
    const top = Math.ceil(
      window.scrollY + panel.getBoundingClientRect().top - offset,
    );
    window.scrollTo({ top, behavior: "instant" });
  },
);
function add() {
  if (authorized(true)) {
    recipeId.value = "";
    open("Ajouter une recette");
  }
}
</script>
<template>
  <section>
    <div class="row spread intro">
      <div>
        <h1>{{ state.userId ? "Mes recettes" : "Les recettes" }}</h1>
        <p aria-live="polite">{{ recipeCount }}</p>
      </div>
      <PButton
        v-if="!offline || state.userId"
        class="page-add"
        aria-label="Ajouter une recette"
        @click="add"
        ><Plus /><span>Ajouter une recette</span></PButton
      >
    </div>
    <div v-if="replacement" class="row spread replacing">
      <strong
        >Remplacer « {{ original?.title }} » dans {{ basket?.title }}</strong
      >
      <PButton variant="text" :disabled="busy" @click="tab = 'Paniers'"
        >Annuler</PButton
      >
    </div>
    <div
      ref="results"
      class="recipe-results"
      :class="{ pinned: keepSearchPinned }"
    >
      <div class="tools">
        <div class="filters">
          <template v-for="[name, icon] in filters" :key="name"
            ><PButton
              unstyled
              v-if="
                ['Toutes', 'Favoris'].includes(name) ||
                state.recipes.some((r) => r.category === name)
              "
              class="filter-pill"
              :aria-pressed="activeFilter === name"
              @click="toggleFilter(name)"
            >
              <component :is="icon" />{{
                ["Apéritif", "Entrée", "Plat", "Dessert", "Boisson"].includes(
                  name,
                )
                  ? name + "s"
                  : name
              }}
            </PButton></template
          >
          <TagChoices v-model="selectedTags" :tags="state.tags" />
        </div>
        <div class="search-row">
          <IconField class="search"
            ><InputIcon><Search /></InputIcon
            ><InputText
              aria-label="Rechercher une recette"
              v-model="search"
              type="search"
              placeholder="Rechercher une recette…"
          /></IconField>
          <TagPicker v-if="state.userId && !offline" manage />
        </div>
      </div>
      <div class="grid">
        <RecipeCard
          v-for="recipe in visibleRecipes"
          :key="recipe.id"
          :recipe="recipe"
        />
      </div>
      <div
        v-if="list.length > limit"
        :key="limit"
        ref="sentinel"
        aria-hidden="true"
      ></div>
      <div v-if="!list.length" class="empty">
        <BookOpen />
        <h3>
          {{
            replacement && state.recipes.length === 1
              ? "Ajoutez une autre recette pour remplacer ce repas"
              : state.recipes.length
                ? "Aucune recette trouvée"
                : "Votre carnet est vide"
          }}
        </h3>
        <PButton
          unstyled
          v-if="
            state.recipes.length && (!replacement || state.recipes.length > 1)
          "
          @click="resetFilters"
        >
          Réinitialiser les filtres</PButton
        ><PButton unstyled v-else @click="add">
          Saisir une recette ou importer un lien
        </PButton>
      </div>
    </div>
  </section>
</template>

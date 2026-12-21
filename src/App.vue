<script setup lang="ts">
import { splitSteps } from "../shared/steps";
import TagPicker from "./TagPicker.vue";
import TagChoices from "./TagChoices.vue";
import RecipeTags from "./RecipeTags.vue";
import PageTabs from "./PageTabs.vue";
import { offline, updateReady, applyUpdate } from "./pwa";
import Message from "primevue/message";
import Toast from "primevue/toast";
import ConfirmDialog from "primevue/confirmdialog";
import { useConfirm } from "primevue/useconfirm";
import IconField from "primevue/iconfield";
import InputIcon from "primevue/inputicon";
import { useNotifications } from "./notifications";
import InputText from "primevue/inputtext";
import { ref, computed, watch, nextTick, defineAsyncComponent } from "vue";
import {
  ArrowLeftRight,
  BookOpen,
  ShoppingBasket,
  Heart,
  Plus,
  Search,
  ChefHat,
  Pencil,
  Trash2,
  LayoutGrid,
  Salad,
  Utensils,
  CakeSlice,
  Croissant,
} from "@lucide/vue";
import {
  state,
  dialog,
  tab,
  error,
  busy,
  basket,
  basketId,
  current,
  recipeId,
  initialize,
  open,
  send,
  authorized,
} from "./store";
import { amount, scale, type Card, type Meal } from "../shared/model";
import ServingPicker from "./ServingPicker.vue";
import RecipeGallery from "./RecipeGallery.vue";
import RecipeImage from "./RecipeImage.vue";
import RecipeDuration from "./RecipeDuration.vue";
import { menuTitle } from "./menu";
const Account = defineAsyncComponent(() => import("./Account.vue"));
const Editor = defineAsyncComponent(() => import("./Editor.vue"));
const Planner = defineAsyncComponent(() => import("./Planner.vue"));
const notify = useNotifications();
const confirm = useConfirm();
function confirmRecipeDeletion(recipe: Card) {
  const affected = state.value.baskets.filter((b) =>
    b.meals.some((m) => m.recipeId === recipe.id),
  );
  const scope = state.value.family ? " pour toute la famille" : "";
  const impact = affected.length
    ? ` La recette sera retirée des paniers suivants et leurs listes de courses seront recalculées. ${affected.map((b) => b.title).join(" · ")}`
    : "";
  confirm.require({
    header: "Supprimer la recette ?",
    message: `« ${recipe.title} » sera définitivement supprimée du carnet${scope}.${impact}`,
    defaultFocus: "reject",
    rejectProps: { label: "Annuler", variant: "text" },
    acceptProps: { label: "Confirmer la suppression", severity: "danger" },
    accept: () =>
      send("deleteRecipe", { id: recipe.id }, () => {
        delete servings.value[recipe.id];
        open("");
        recipeId.value = "";
        notify.success("Recette supprimée · " + recipe.title);
      }),
  });
}
watch(error, (message) => {
  if (message) notify.error(message);
});
const replacement = ref<Meal>();
// A family member can remove a recipe while its editor is open.
watch(current, (next, old) => {
  if (
    old &&
    !next &&
    ["Recette", "Modifier la recette"].includes(dialog.value)
  ) {
    open("");
    recipeId.value = "";
  }
});
const basketRecipes = computed(
  () => new Map(basket.value?.meals.map((meal) => [meal.recipeId, meal.count])),
);
function basketAction(recipe: Card) {
  if (basketRecipes.value.has(recipe.id)) return "Déjà dans le panier";
  return replacement.value
    ? "Remplacer par " + recipe.title
    : "Ajouter au panier";
}
const original = computed(() =>
  state.value.recipes.find((r) => r.id === replacement.value?.recipeId),
);
function startReplacement(meal: Meal) {
  basketId.value = basket.value.id;
  replacement.value = meal;
  resetFilters();
  tab.value = "Recettes";
  window.scrollTo(0, 0);
}
watch(tab, (page) => {
  if (page !== "Recettes") replacement.value = undefined;
});
const servings = ref<Record<string, number>>({});
function selectedCount(recipe: Card) {
  return (
    basketRecipes.value.get(recipe.id) ??
    servings.value[recipe.id] ??
    replacement.value?.count ??
    basket.value?.defaultServings ??
    recipe.servings
  );
}
watch([() => basket.value?.id, replacement], () => {
  servings.value = {};
});
function addToBasket(id: string, count: number) {
  if (!authorized() || basketRecipes.value.has(id)) return;
  const target = basket.value;
  const previous = replacement.value;
  send(
    "meal",
    {
      ...previous,
      basket: target?.id,
      title: target ? undefined : menuTitle(),
      recipeId: id,
      count,
    },
    (result: { basketId: string }) => {
      basketId.value = result.basketId;
      delete servings.value[id];
      open("");
      if (previous) tab.value = "Paniers";
      notify.success(
        (previous ? "Repas remplacé · " : "Ajouté au panier · ") +
          basket.value.title,
      );
    },
  );
}
const filters = [
  ["Toutes", LayoutGrid],
  ["Favoris", Heart],
  ["Entrée", Salad],
  ["Plat", Utensils],
  ["Dessert", CakeSlice],
  ["Petit-déjeuner", Croissant],
  ["Boisson", Utensils],
  ["Autre", Utensils],
] as const;
const selectedTags = ref<string[]>([]);
watch(
  () => state.value.tags,
  (tags) => {
    const valid = selectedTags.value.filter((id) =>
      tags.some((tag) => tag.id === id),
    );
    if (valid.length !== selectedTags.value.length) selectedTags.value = valid;
  },
);
type Filter = (typeof filters)[number][0];
const search = ref("");
const filter = ref<Exclude<Filter, "Toutes">>();
const count = ref(2);
const activeFilter = computed(
  () => filter.value ?? (selectedTags.value.length ? undefined : "Toutes"),
);
function toggleFilter(name: Filter) {
  if (name === "Toutes") {
    filter.value = undefined;
    selectedTags.value = [];
  } else {
    filter.value = filter.value === name ? undefined : name;
  }
}
function resetFilters() {
  toggleFilter("Toutes");
  search.value = "";
}
const normalize = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const favorite = (r: Card) => r.fans.includes(state.value.email);
const list = computed(() =>
  state.value.recipes.filter(
    (r) =>
      r.id !== replacement.value?.recipeId &&
      selectedTags.value.every((id) => r.tagIds?.includes(id)) &&
      (!filter.value ||
        filter.value === r.category ||
        (filter.value === "Favoris" && favorite(r))) &&
      normalize(
        [r.title, ...r.ingredients.map((i) => i.name)].join(" "),
      ).includes(normalize(search.value)),
  ),
);
const results = ref<HTMLElement>();
const keepSearchPinned = ref(false);
watch(results, () => {
  keepSearchPinned.value = false;
});
watch([search, filter, selectedTags], async () => {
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
});
function show(r: Card) {
  recipeId.value = r.id;
  count.value = selectedCount(r);
  open("Recette");
}
function add() {
  if (authorized()) {
    recipeId.value = "";
    open("Ajouter une recette");
  }
}
function account() {
  open(state.value.email ? "Ma famille" : "Connexion");
}
watch(() => state.value.email, resetFilters);
function handleInvite() {
  if (/^#[a-f0-9-]{36}$/.test(location.hash)) account();
}
initialize().then(handleInvite);
window.addEventListener("hashchange", handleInvite);
</script>
<template>
  <Toast position="bottom-center" :base-z-index="2000" :limit="3" />
  <ConfirmDialog dismissable-mask :draggable="false" />
  <Message v-if="offline" severity="warn" :closable="false"
    >Hors connexion ·
    {{
      state.email
        ? "Consultation en lecture seule"
        : "Connectez-vous à Internet pour ouvrir votre carnet"
    }}</Message
  >
  <div
    v-if="updateReady && !offline && !dialog"
    class="update-notice"
    role="status"
  >
    Nouvelle version disponible
    <PButton size="small" variant="text" :disabled="busy" @click="applyUpdate"
      >Mettre à jour</PButton
    >
  </div>
  <PageTabs
    :account-label="state.email ? state.family || state.name : 'Connexion'"
    @account="account"
  >
    <section>
      <div class="row spread intro">
        <div>
          <h1>{{ state.email ? "Mes recettes" : "Les recettes" }}</h1>
          <p>
            {{
              state.email
                ? state.recipes.length +
                  " recette" +
                  (state.recipes.length > 1 ? "s" : "") +
                  " dans votre carnet"
                : "Découvrez les recettes et créez votre carnet en famille."
            }}
          </p>
        </div>
        <PButton class="page-add" aria-label="Ajouter une recette" @click="add"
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
                  ["Entrée", "Plat", "Dessert", "Boisson"].includes(name)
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
            <TagPicker v-if="state.email" manage />
          </div>
        </div>
        <div class="grid">
          <article v-for="r in list" :key="r.id">
            <PButton
              unstyled
              class="picture"
              :aria-label="r.title"
              @click="show(r)"
            >
              <ChefHat /><RecipeImage v-if="r.image" :image="r.image" />
            </PButton>
            <PButton
              unstyled
              class="like"
              :aria-pressed="favorite(r)"
              :aria-label="'Favori ' + r.title"
              @click="authorized() && send('favorite', { id: r.id })"
            >
              <Heart />
            </PButton>
            <div class="info">
              <small>{{ r.category }}</small><PButton
                unstyled
                class="title"
                @click="show(r)"
              >
                {{ r.title }}
              </PButton>
              <RecipeTags compact :ids="r.tagIds" />
              <div class="meta">
                <RecipeDuration :minutes="r.minutes" />
                <ServingPicker
                  :model-value="selectedCount(r)"
                  :disabled="basketRecipes.has(r.id)"
                  @update:model-value="servings[r.id] = $event"
                />
                <PButton
                  unstyled
                  :disabled="busy || basketRecipes.has(r.id)"
                  :aria-label="basketAction(r)"
                  :title="basketAction(r)"
                  @click="addToBasket(r.id, selectedCount(r))"
                >
                  <ShoppingBasket v-if="basketRecipes.has(r.id)" />
                  <ArrowLeftRight v-else-if="replacement" />
                  <Plus v-else />
                </PButton>
              </div>
            </div>
          </article>
        </div>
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
    <template #planner="{ page }"
      ><Planner :page="page" @replace="startReplacement"
    /></template>
  </PageTabs>
  <Modal
    :class="{ 'creation-dialog': dialog === 'Ajouter une recette' }"
    :visible="!!dialog && dialog !== 'Nouveau panier'"
    :header="dialog === 'Recette' ? current?.title : dialog"
    @update:visible="open('')"
  >
    <Account
      v-if="['Connexion', 'Inscription', 'Ma famille'].includes(dialog)"
    />
    <Editor
      v-else-if="
        ['Ajouter une recette', 'Modifier la recette'].includes(dialog)
      "
    />
    <div v-else-if="current" class="stack">
      <RecipeGallery v-if="current.image" :key="current.id" :recipe="current" />
      <div class="row spread">
        <RecipeDuration :minutes="current.minutes" />
        <ServingPicker v-model="count" />
      </div>
      <TagPicker v-if="state.email" :key="current.id" :preview="current" />
      <small v-if="current.fans.length"
        >En favori chez {{ current.fans.join(", ") }}</small
      >
      <h3>Ingrédients</h3>
      <div v-for="(i, n) in scale(current, count)" :key="n">
        <b>{{ amount(i.qty) }} {{ i.unit }}</b> {{ i.name }}
      </div>
      <h3 v-if="current.steps">Préparation</h3>
      <ol v-if="current.steps" class="preparation">
        <li v-for="(step, index) in splitSteps(current.steps)" :key="index">
          {{ step }}
        </li>
      </ol>
      <PButton
        :disabled="busy || basketRecipes.has(current.id)"
        @click="addToBasket(current.id, count)"
        >{{ basketAction(current) }}</PButton
      >
      <PButton unstyled v-if="state.email" @click="open('Modifier la recette')">
        <Pencil />Modifier la recette
      </PButton>
      <PButton
        v-if="state.email"
        severity="danger"
        variant="text"
        :disabled="busy"
        @click="confirmRecipeDeletion(current)"
      >
        <Trash2 />Supprimer la recette
      </PButton>
    </div>
  </Modal>
</template>

<script setup lang="ts">
import { formatDuration, recipeDurations } from "@shared/durations";
import { MAX_PAGE_BYTES } from "@shared/importLimits";
import IngredientField from "./IngredientField.vue";
import ReorderList from "@/components/ReorderList.vue";
import { moveItem } from "@/utils/moveItem";
import {
  ingredientNames,
  suggestUnits,
  withoutConnector,
} from "@shared/ingredients";
import { searchText } from "@shared/text";
import InputText from "primevue/inputtext";
import DescriptionEditor from "./DescriptionEditor.vue";
import InputNumber from "primevue/inputnumber";
import { categories } from "../useRecipeFilters";
import Select from "primevue/select";
import RecipeEditorLayout from "./RecipeEditorLayout.vue";
import StepEditor from "./StepEditor.vue";
import { splitSteps, joinSteps } from "@shared/steps";
import { computed, ref } from "vue";
import { Trash2, Plus, Link2 } from "@lucide/vue";
import { useNotifications } from "@/composables/useNotifications";
import { state, current, busy, open } from "@/stores/cookbook";
import { send } from "@/stores/actions";
import { recipePhotos, type Recipe } from "@shared/model";
import TagPicker from "@/features/tags/TagPicker.vue";
import { offline } from "@/pwa/pwa";
import BookScan from "./BookScan.vue";
import PhotoField from "./PhotoField.vue";
const draftVersion = ref(0);

const processing = ref(false);
const notify = useNotifications();
const catalog = computed(() => ingredientNames(state.value.recipes));
const customUnits = computed(() => [
  ...new Set(
    state.value.recipes
      .flatMap((recipe) => recipe.ingredients.map((i) => i.unit))
      .filter(Boolean),
  ),
]);
function suggestIngredients(query: string) {
  const text = searchText(withoutConnector(query.trim()));
  return catalog.value
    .filter((name) => searchText(name).includes(text))
    .slice(0, 12);
}
const blank = () => ({ qty: null, unit: "", name: "" });
const url = ref("");
const tab = ref("create");
const draft = ref<Recipe>(
  current.value
    ? JSON.parse(JSON.stringify(current.value))
    : {
        title: "",
        ...recipeDurations(20, 0),
        category: "Plat",
        image: "",
        servings: 2,
        steps: "",
        ingredients: [blank()],
      },
);
const ingredientKeys = new WeakMap<object, string>();
let nextKey = 0;
function ingredientKey(item: Recipe["ingredients"][number]) {
  let key = ingredientKeys.get(item);
  if (!key) {
    key = String(++nextKey);
    ingredientKeys.set(item, key);
  }
  return key;
}
function moveIngredient(from: number, to: number) {
  draft.value.ingredients = moveItem(draft.value.ingredients, from, to);
}
const times = computed(() =>
  recipeDurations(
    draft.value.prepMinutes,
    draft.value.cookMinutes,
    draft.value.minutes,
  ),
);
function createStep(text = "") {
  return { id: String(++nextKey), text };
}
function editableSteps(text: string) {
  const steps = splitSteps(text);
  return (steps.length ? steps : [""]).map(createStep);
}
const tagIds = ref([...(current.value?.tagIds ?? [])]);
const photos = ref<(string | Blob)[]>(recipePhotos(draft.value));
const steps = ref(editableSteps(draft.value.steps));
const preparation = computed(() =>
  joinSteps(steps.value.map((step) => step.text)),
);
function applyImport(r: Recipe) {
  if (!r.ingredients.length) r.ingredients.push(blank());
  tab.value = "create";
  draftVersion.value++;
  photos.value = recipePhotos(r);
  draft.value = r;
  steps.value = editableSteps(r.steps);
}
function load() {
  send<Recipe>("import", { url: url.value }, acceptRecipe);
}
function acceptRecipe(r: Recipe) {
  if (current.value) {
    if (!r.steps.trim()) {
      notify.warn("Aucune étape trouvée. Votre préparation reste inchangée.");
      return;
    }
    steps.value = editableSteps(r.steps);
    notify.success(
      "Étapes importées. Vérifiez la préparation avant d’enregistrer.",
    );
    return;
  }
  applyImport(r);
  if (!r.steps)
    notify.warn(
      "Aucune étape trouvée sur cette page. Vous pouvez les saisir dans Préparation.",
    );
}
const htmlInput = ref<HTMLInputElement>();
async function loadHtml(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file || busy.value || processing.value) return;
  processing.value = true;
  try {
    const { extract } = await import("../../../../server/extract");
    const html = await file.slice(0, MAX_PAGE_BYTES).text();
    const base = URL.canParse(url.value) ? new URL(url.value) : undefined;
    acceptRecipe(extract(html, base, file.size > MAX_PAGE_BYTES));
  } catch {
    notify.warn(
      "Recette introuvable dans ce fichier HTML. Essayez une photo de la recette.",
    );
  } finally {
    processing.value = false;
  }
}
function save() {
  if (processing.value) return;
  send(
    "save",
    {
      id: current.value?.id,
      photos: photos.value.filter(Boolean),
      recipe: {
        ...draft.value,
        ...times.value,
        description: draft.value.description ?? "",
        tagIds: tagIds.value,
        steps: preparation.value,
        ingredients: draft.value.ingredients.map((i) => ({
          ...i,
          qty: i.qty || null,
        })),
      },
    },
    () => {
      open("");
      notify.success("Recette enregistrée · " + draft.value.title);
    },
  );
}
</script>
<template>
  <RecipeEditorLayout v-model="tab" :editing="!!current" :importing="busy">
    <template #import>
      <form v-if="!offline" @submit.prevent="load">
        <InputText
          v-model="url"
          type="url"
          required
          placeholder="Lien vers une recette"
          aria-label="Lien de recette"
        /><PButton type="submit" :disabled="busy || processing"
          ><Link2 />{{
            current
              ? preparation
                ? "Remplacer les étapes"
                : "Importer les étapes"
              : "Importer"
          }}</PButton
        >
      </form>
      <input
        ref="htmlInput"
        hidden
        type="file"
        accept=".html,.htm,text/html"
        @change="loadHtml"
      />
      <PButton
        variant="text"
        type="button"
        :disabled="busy || processing"
        @click="htmlInput?.click()"
      >
        {{
          current
            ? "Remplacer les étapes depuis un fichier HTML"
            : "Importer une page HTML enregistrée"
        }}
      </PButton>
      <BookScan
        v-if="!current"
        :disabled="busy || processing"
        @import="applyImport"
      />
    </template>
    <form @submit.prevent="save">
      <label
        >Nom de la recette<InputText required v-model="draft.title"
      /></label>
      <DescriptionEditor
        :key="draftVersion"
        v-model:text="draft.description"
        v-model:html="draft.descriptionHtml"
      />
      <PhotoField
        :key="'photos-' + draftVersion"
        :imported-image="draftVersion ? draft.image : undefined"
        v-model="photos"
        v-model:processing="processing"
      />
      <div class="recipe-fields">
        <div class="field">
          <span id="category-label">Catégorie</span>
          <Select
            v-model="draft.category"
            aria-labelledby="category-label"
            :options="categories"
          />
        </div>
        <label
          >Personnes<InputNumber
            required
            v-model="draft.servings"
            :min="1"
            :max="999"
        /></label>
        <label
          >Préparation (min)<InputNumber
            v-model="draft.prepMinutes"
            :min="0"
            :max="10000"
            :use-grouping="false"
            placeholder="—"
        /></label>
        <label
          >Cuisson (min)<InputNumber
            v-model="draft.cookMinutes"
            :min="0"
            :max="10000"
            :use-grouping="false"
            placeholder="—"
        /></label>
      </div>
      <small aria-live="polite"
        >Total : {{ formatDuration(times.minutes)
        }}<span v-if="times.prepMinutes == null || times.cookMinutes == null">
          · Renseignez les deux durées pour recalculer le total. Indiquez 0 pour
          une recette sans cuisson.</span
        ></small
      >
      <TagPicker v-model="tagIds" />
      <strong>Ingrédients</strong>
      <ReorderList
        v-slot="{ item: i, index }"
        class="recipe-reorder"
        :items="draft.ingredients"
        :item-key="ingredientKey"
        :item-label="(item) => item.name || 'l’ingrédient'"
        allow-offline
        @move="moveIngredient"
      >
        <span class="ingredient-number">Ingrédient {{ index + 1 }}</span>
        <div class="ingredient">
          <InputNumber
            v-model="i.qty"
            aria-label="Quantité"
            locale="fr-FR"
            :min="0.001"
            :max-fraction-digits="6"
            :use-grouping="false"
            placeholder="Qté"
          />
          <IngredientField
            v-model="i.unit"
            label="Unité"
            :suggest="(query) => suggestUnits(query, customUnits)"
          />
          <IngredientField
            v-model="i.name"
            label="Ingrédient"
            required
            :suggest="suggestIngredients"
          />
        </div>
        <PButton
          variant="text"
          type="button"
          severity="danger"
          :disabled="draft.ingredients.length === 1"
          aria-label="Retirer"
          @click="draft.ingredients.splice(index, 1)"
        >
          <Trash2 />
        </PButton>
      </ReorderList>
      <PButton
        variant="text"
        type="button"
        @click="draft.ingredients.push(blank())"
      >
        <Plus /> Ajouter un ingrédient
      </PButton>
      <StepEditor v-model="steps" @add="steps.push(createStep())" />
      <small v-if="offline"
        >Gardez cette fenêtre ouverte et revenez dans l’application avec une
        connexion pour enregistrer la recette.</small
      >
      <PButton type="submit" :disabled="busy || processing || offline"
        >Enregistrer la recette</PButton
      >
    </form>
  </RecipeEditorLayout>
</template>

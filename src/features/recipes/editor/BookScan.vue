<script setup lang="ts">
import { computed, ref } from "vue";
import { Camera, Images, Crop, Trash2, ScanText } from "@lucide/vue";
import Divider from "primevue/divider";
import Slider from "primevue/slider";
import Select from "primevue/select";
import type { Recipe } from "@shared/model";

import { preparePage, type ScanPage } from "@/services/scanImages";

import { offline } from "@/pwa/pwa";
import { pendingAction, report } from "@/stores/cookbook";
import { useNotifications } from "@/composables/useNotifications";

const props = defineProps<{ disabled: boolean }>();
const emit = defineEmits<{ import: [recipe: Recipe] }>();
const notify = useNotifications();
const camera = ref<HTMLInputElement>();
const gallery = ref<HTMLInputElement>();
const regions = [
  { label: "Page entière", value: "auto" },
  { label: "Ingrédients", value: "ingredients" },
  { label: "Préparation", value: "steps" },
];
const pages = ref<ScanPage[]>([]);
const editing = ref<ScanPage>();
const preparing = ref(false);
const locked = computed(() => props.disabled || preparing.value);
async function add(event: Event) {
  const input = event.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  input.value = "";
  if (locked.value || !files.length) return;
  preparing.value = true;
  try {
    for (const file of files) pages.value.push(await preparePage(file));
  } catch (error) {
    report(error);
  } finally {
    preparing.value = false;
  }
}
function remove(index: number) {
  if (editing.value === pages.value[index]) editing.value = undefined;
  pages.value.splice(index, 1);
}
function split(page: ScanPage, index: number) {
  page.region = "ingredients";
  page.horizontal = [0, 50];
  pages.value.splice(index + 1, 0, {
    ...page,
    region: "steps",
    horizontal: [50, 100],
    vertical: [...page.vertical],
  });
  editing.value = page;
}
async function analyze() {
  if (locked.value || !pages.value.length) return;
  pendingAction.value = "scan";
  try {
    const { scanPages } = await import("@/services/scan");
    const { recipe, warning } = await scanPages(pages.value);
    pages.value = [];
    editing.value = undefined;
    emit("import", recipe);
    notify.warn(warning);
  } catch (error) {
    report(error);
  } finally {
    pendingAction.value = "";
  }
}
</script>
<template>
  <Divider v-if="!offline" align="center">ou</Divider>
  <section class="stack scan" aria-label="Importer depuis un livre">
    <strong>Recette en photo</strong>
    <small>Ajoutez les pages d’une même recette dans l’ordre de lecture.</small>
    <input
      ref="camera"
      hidden
      type="file"
      accept="image/jpeg,image/png,image/webp"
      capture="environment"
      @change="add"
    />
    <input
      ref="gallery"
      hidden
      type="file"
      accept="image/jpeg,image/png,image/webp"
      multiple
      @change="add"
    />
    <div class="choices">
      <PButton
        type="button"
        variant="outlined"
        :disabled="locked"
        @click="camera?.click()"
        ><Camera />Prendre une photo</PButton
      >
      <PButton
        type="button"
        variant="outlined"
        :disabled="locked"
        @click="gallery?.click()"
        ><Images />Galerie</PButton
      >
    </div>
    <small v-if="preparing" role="status">Préparation des photos…</small>
    <div v-for="(page, index) in pages" :key="index" class="page">
      <div class="row">
        <img :src="page.preview" alt="" />
        <strong>Page {{ index + 1 }}</strong>
        <PButton
          type="button"
          variant="text"
          :disabled="locked"
          :aria-pressed="editing === page"
          :aria-label="'Recadrer la page ' + (index + 1)"
          @click="editing = editing === page ? undefined : page"
          ><Crop
        /></PButton>
        <PButton
          type="button"
          variant="text"
          :disabled="locked"
          :aria-label="'Retirer la page ' + (index + 1)"
          @click="remove(index)"
          ><Trash2
        /></PButton>
      </div>
      <Select
        v-model="page.region"
        :options="regions"
        option-label="label"
        option-value="value"
        :aria-label="'Contenu de la page ' + (index + 1)"
      />
      <div v-if="editing === page" class="crop">
        <PButton
          v-if="page.region === 'auto'"
          type="button"
          variant="text"
          @click="split(page, index)"
          >Séparer en deux colonnes</PButton
        >
        <div class="preview-page">
          <img :src="page.preview" alt="Zone de lecture" />
          <span
            :style="{
              inset:
                page.vertical[0] +
                '% ' +
                (100 - page.horizontal[1]) +
                '% ' +
                (100 - page.vertical[1]) +
                '% ' +
                page.horizontal[0] +
                '%',
            }"
          />
        </div>
        <small>Gauche et droite</small>
        <Slider
          v-model="page.horizontal"
          range
          aria-label="Limites horizontales"
        />
        <small>Haut et bas</small>
        <Slider v-model="page.vertical" range aria-label="Limites verticales" />
        <PButton type="button" variant="text" @click="editing = undefined"
          >Terminer le recadrage</PButton
        >
      </div>
    </div>
    <template v-if="pages.length">
      <small
        >Lecture en français sur cet appareil. Les photos restent privées. La
        première analyse nécessite une connexion pour télécharger le moteur de
        lecture.</small
      >
      <PButton type="button" :disabled="locked" @click="analyze"
        ><ScanText />Analyser les photos</PButton
      >
    </template>
  </section>
</template>
<style scoped>
.scan {
  gap: 12px;
}
.choices {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr));
  gap: 10px;
}
.row img {
  width: 52px;
  height: 60px;
  object-fit: contain;
  background: var(--subtle-background);
  border-radius: 6px;
}
.row strong {
  margin-right: auto;
}
.page {
  display: grid;
  gap: 8px;
  grid-template-columns: minmax(0, 1fr);
}
.crop {
  grid-template-columns: minmax(0, 1fr);
  display: grid;
  gap: 16px;
  padding: 12px;
}
.preview-page {
  position: relative;
  overflow: hidden;
  justify-self: center;
  max-width: 100%;
}
.preview-page img {
  display: block;
  max-width: 100%;
  max-height: 42dvh;
}
.preview-page span {
  position: absolute;
  border: 2px solid var(--orange);
  box-shadow: 0 0 0 100vmax #0009;
}
</style>

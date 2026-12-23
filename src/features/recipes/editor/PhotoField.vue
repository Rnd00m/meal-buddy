<script setup lang="ts">
import { moveItem } from "@/utils/moveItem";
import FileUpload, { type FileUploadSelectEvent } from "primevue/fileupload";
import SelectButton from "primevue/selectbutton";
import InputText from "primevue/inputtext";
import ProgressSpinner from "primevue/progressspinner";
import { Pencil, Star, Trash2, Plus } from "@lucide/vue";
import { computed, ref, onBeforeUnmount } from "vue";
import RecipeImage from "@/features/recipes/RecipeImage.vue";
import { useNotifications } from "@/composables/useNotifications";
import { isStored, optimizePhoto } from "@/services/photos";
import { maxPhotoKiB } from "@shared/photos";
import { maxPhotos } from "@shared/model";

const props = defineProps<{ importedImage?: string }>();
const previewUrl = ref(props.importedImage);
const previewFailed = ref(false);
const photos = defineModel<(string | Blob)[]>({ required: true });
const processing = defineModel<boolean>("processing", { required: true });
const notify = useNotifications();
const first = photos.value[0];
const mode = ref(
  first instanceof Blob || isStored(first || "") ? "Fichier" : "Lien",
);
const rows = computed(() =>
  mode.value === "Lien" && !photos.value.length ? [""] : photos.value,
);
const picker = ref<InstanceType<typeof FileUpload>>();
let mounted = true;
onBeforeUnmount(() => {
  mounted = false;
});

function remove(index: number) {
  if (photos.value[index] === previewUrl.value) previewUrl.value = undefined;
  photos.value.splice(index, 1);
}
function cover(index: number) {
  photos.value = moveItem(photos.value, index, 0);
}
async function select(event: FileUploadSelectEvent) {
  const files = Array.from(event.files) as (File & { objectURL?: string })[];
  for (const file of files)
    if (file.objectURL) URL.revokeObjectURL(file.objectURL);
  processing.value = true;
  try {
    if (files.length + photos.value.length > maxPhotos) {
      notify.warn(
        "Choisissez au maximum " + maxPhotos + " photos par recette.",
      );
      return;
    }
    // Process one bitmap at a time to keep memory usage low on phones.
    for (const file of files) {
      try {
        const image = await optimizePhoto(file);
        if (!mounted) return;
        photos.value = [...photos.value, image];
      } catch (e) {
        if (!mounted) return;
        notify.error(e instanceof Error ? e.message : "Photo invalide.");
      }
    }
  } finally {
    processing.value = false;
    picker.value?.clear();
  }
}
</script>
<template>
  <div class="field">
    <div class="row spread">
      <span>Photos ({{ maxPhotos }} maximum)</span>
      <SelectButton
        v-model="mode"
        :options="['Lien', 'Fichier']"
        :allow-empty="false"
        :disabled="processing"
        aria-label="Source des photos"
        @change="
          photos = [];
          previewUrl = undefined;
        "
      />
    </div>
    <template v-if="mode === 'Fichier'">
      <div class="row spread">
        <FileUpload
          mode="basic"
          ref="picker"
          multiple
          custom-upload
          accept="image/jpeg,image/png,image/webp"
          choose-label="Choisir des photos"
          :disabled="processing || photos.length >= maxPhotos"
          @select="select"
        >
          <template #filelabel><span /></template>
        </FileUpload>
        <ProgressSpinner
          v-if="processing"
          aria-label="Compression des photos"
          style="width: 28px; height: 28px"
        />
      </div>
      <small
        >JPEG, PNG ou WebP, 15 Mo par fichier. Compression à
        {{ maxPhotoKiB }} Ko maximum par photo.</small
      >
    </template>
    <small v-else
      >Les photos seront copiées dans votre espace privé à l’enregistrement de
      la recette ({{ maxPhotoKiB }} Ko maximum par photo).</small
    >
    <div v-for="(photo, index) in rows" :key="index" class="field">
      <small>{{ index === 0 ? "Couverture" : "Photo " + (index + 1) }}</small>
      <div class="photo-row">
        <template v-if="previewUrl && photo === previewUrl">
          <small v-if="previewFailed" class="preview-fallback" role="status"
            >Aperçu indisponible</small
          >
          <RecipeImage
            v-else
            class="preview"
            :image="photo"
            alt="Aperçu de la photo importée"
            @error="previewFailed = true"
          />
          <PButton
            type="button"
            variant="text"
            aria-label="Modifier le lien de la photo importée"
            title="Modifier le lien"
            @click="previewUrl = undefined"
            ><Pencil
          /></PButton>
        </template>
        <InputText
          v-else-if="mode === 'Lien' && typeof photo === 'string'"
          type="url"
          pattern="https://.*"
          :aria-label="
            index
              ? 'Lien HTTPS de la photo ' + (index + 1)
              : 'Lien HTTPS de la photo'
          "
          placeholder="https://…"
          :model-value="photo"
          @update:model-value="photos[index] = $event?.trim() ?? ''"
        />
        <RecipeImage v-else class="preview" :image="photo" />
        <PButton
          v-if="index"
          type="button"
          variant="text"
          :disabled="processing || !photo"
          :aria-label="'Utiliser la photo ' + (index + 1) + ' en couverture'"
          title="Définir comme couverture"
          @click="cover(index)"
          ><Star
        /></PButton>
        <PButton
          v-if="photo || index"
          type="button"
          variant="text"
          severity="danger"
          :disabled="processing"
          :aria-label="'Retirer la photo ' + (index + 1)"
          @click="remove(index)"
          ><Trash2
        /></PButton>
      </div>
    </div>
    <PButton
      v-if="mode === 'Lien' && photos.length < maxPhotos"
      variant="text"
      type="button"
      :disabled="!photos.length || !photos.at(-1)"
      @click="photos.push('')"
      ><Plus /> Ajouter un lien</PButton
    >
  </div>
</template>
<style scoped>
.photo-row {
  display: flex;
  align-items: center;
  gap: 4px;
}
.photo-row .p-button {
  padding: 10px;
}
.preview,
.preview-fallback {
  margin-right: auto;
  min-width: 0;
}
.preview {
  width: 96px;
  height: 68px;
  object-fit: cover;
  border-radius: 12px;
}
</style>

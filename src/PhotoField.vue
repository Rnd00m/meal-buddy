<script setup lang="ts">
import FileUpload, { type FileUploadSelectEvent } from "primevue/fileupload";
import SelectButton from "primevue/selectbutton";
import InputText from "primevue/inputtext";
import ProgressSpinner from "primevue/progressspinner";
import { ref, onBeforeUnmount } from "vue";
import RecipeImage from "./RecipeImage.vue";
import { useNotifications } from "./notifications";
import { isStored, optimizePhoto } from "./utils/photos";

const image = defineModel<string>({ required: true });
const file = defineModel<Blob | undefined>("file");
const processing = defineModel<boolean>("processing", { required: true });
const notify = useNotifications();
const mode = ref(isStored(image.value) ? "Fichier" : "Lien");
let mounted = true;
const preview = ref("");
const picker = ref<InstanceType<typeof FileUpload>>();
function reset() {
  if (preview.value) URL.revokeObjectURL(preview.value);
  preview.value = "";
  file.value = undefined;
  image.value = "";
  picker.value?.clear();
}
onBeforeUnmount(() => {
  mounted = false;
  if (preview.value) URL.revokeObjectURL(preview.value);
});
async function select(event: FileUploadSelectEvent) {
  const source = event.files[0] as File & { objectURL?: string };
  if (!source) return;
  if (source.objectURL) URL.revokeObjectURL(source.objectURL);
  processing.value = true;
  try {
    const optimized = await optimizePhoto(source);
    if (!mounted) return;
    reset();
    file.value = optimized;
    preview.value = URL.createObjectURL(optimized);
  } catch (e) {
    notify.error(e instanceof Error ? e.message : "Photo invalide.");
  } finally {
    processing.value = false;
    picker.value?.clear();
  }
}
</script>
<template>
  <div class="field">
    <div class="row spread">
      <span>Photo (facultative)</span>
      <SelectButton
        v-model="mode"
        :options="['Lien', 'Fichier']"
        :allow-empty="false"
        :disabled="processing"
        aria-label="Source de la photo"
        @change="reset"
      />
    </div>
    <InputText
      v-if="mode === 'Lien'"
      v-model.trim="image"
      type="url"
      pattern="https://.*"
      placeholder="https://…"
      aria-label="Lien HTTPS de la photo"
    />
    <template v-else>
      <div class="row spread">
        <FileUpload
          mode="basic"
          ref="picker"
          custom-upload
          accept="image/jpeg,image/png,image/webp"
          choose-label="Choisir une photo"
          :disabled="processing"
          @select="select"
          ><template #filelabel><span /></template
        ></FileUpload>
        <ProgressSpinner
          v-if="processing"
          aria-label="Compression de la photo"
          style="width: 28px; height: 28px"
        />
        <small v-else-if="file"
          >WebP · {{ Math.ceil(file.size / 1024) }} Ko</small
        >
      </div>
      <small
        >JPEG, PNG ou WebP, 15 Mo maximum. Compression avant envoi à 200 Ko
        maximum.</small
      >
    </template>
    <div v-if="preview || image" class="row">
      <RecipeImage
        v-if="mode === 'Fichier'"
        class="preview"
        :image="preview || image"
      />
      <PButton
        type="button"
        variant="text"
        :disabled="processing"
        @click="reset"
        >Retirer la photo</PButton
      >
    </div>
  </div>
</template>
<style scoped>
.preview {
  width: 96px;
  height: 68px;
  object-fit: cover;
  border-radius: 12px;
}
</style>

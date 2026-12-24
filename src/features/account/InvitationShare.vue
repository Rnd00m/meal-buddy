<script setup lang="ts">
import { ref } from "vue";
import { QrcodeCanvas } from "qrcode.vue";
import InputText from "primevue/inputtext";
import { Copy, Download, Share2 } from "@lucide/vue";
import { useNotifications } from "@/composables/useNotifications";

const props = defineProps<{ link: string; kind: "family" | "signup" }>();
const family = props.kind === "family";
const label = family ? "d’invitation familiale" : "d’inscription";
const filename = family
  ? "invitation-famille-meal-buddy.png"
  : "invitation-meal-buddy.png";
const notify = useNotifications();
const qr = ref<HTMLElement>();
const canShare = typeof navigator.share === "function";
async function copy() {
  try {
    await navigator.clipboard.writeText(props.link);
    notify.success("Lien " + label + " copié");
  } catch {
    notify.warn("Sélectionnez le lien pour le copier manuellement.");
  }
}
function save() {
  const canvas = qr.value?.querySelector("canvas");
  if (!canvas) return;
  const a = document.createElement("a");
  a.download = filename;
  a.href = canvas.toDataURL();
  a.click();
}
async function share() {
  try {
    const canvas = qr.value?.querySelector("canvas");
    const photo =
      canvas &&
      (await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve)));
    const files = photo
      ? [new File([photo], filename, { type: "image/png" })]
      : [];
    const title = family
      ? "Rejoindre ma famille sur Meal Buddy"
      : "Invitation Meal Buddy";
    if (files.length && navigator.canShare?.({ files })) {
      await navigator.share({ title, files });
    } else await navigator.share({ title, url: props.link });
  } catch (e) {
    if (!(e instanceof DOMException && e.name === "AbortError"))
      notify.warn(
        "Partage indisponible. Copiez le lien ou téléchargez le QR code.",
      );
  }
}
</script>
<template>
  <div class="stack" role="group" :aria-label="'Partage du lien ' + label">
    <div ref="qr" class="qr" role="img" :aria-label="'QR code ' + label">
      <QrcodeCanvas :value="link" :size="240" :margin="4" level="M" />
    </div>
    <InputText
      :aria-label="'Lien ' + label"
      readonly
      :model-value="link"
      @focus="($event.target as HTMLInputElement).select()"
    />
    <div class="row actions">
      <PButton v-if="canShare" type="button" @click="share"
        ><Share2 />Partager</PButton
      >
      <PButton type="button" variant="outlined" @click="copy"
        ><Copy />Copier le lien</PButton
      >
      <PButton type="button" variant="text" @click="save"
        ><Download />Télécharger le QR code</PButton
      >
    </div>
  </div>
</template>
<style scoped>
.qr {
  align-self: center;
  max-width: 100%;
}
.qr :deep(canvas) {
  display: block;
  max-width: 100%;
  height: auto !important;
}
.actions {
  justify-content: center;
  flex-wrap: wrap;
}
</style>

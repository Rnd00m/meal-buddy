<script setup lang="ts">
import { ref } from "vue";
import { QrcodeCanvas } from "qrcode.vue";
import InputText from "primevue/inputtext";
import { Copy, Download, QrCode, Share2 } from "@lucide/vue";
import { useNotifications } from "@/composables/useNotifications";
import { issueSignupLink } from "./signupInvitation";
const notify = useNotifications();
const link = ref("");
const pending = ref(false);
const qr = ref<HTMLElement>();
const canShare = typeof navigator.share === "function";
async function generate() {
  if (pending.value) return;
  pending.value = true;
  try {
    link.value = await issueSignupLink();
  } catch (e) {
    notify.error((e as Error).message);
  } finally {
    pending.value = false;
  }
}
async function copy() {
  try {
    await navigator.clipboard.writeText(link.value);
    notify.success("Lien d’inscription copié");
  } catch {
    notify.warn("Sélectionnez le lien pour le copier manuellement.");
  }
}
function save() {
  const canvas = qr.value?.querySelector("canvas");
  if (!canvas) return;
  const a = document.createElement("a");
  a.download = "invitation-meal-buddy.png";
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
      ? [new File([photo], "invitation-meal-buddy.png", { type: "image/png" })]
      : [];
    const title = "Invitation Meal Buddy";
    if (files.length && navigator.canShare?.({ files })) {
      await navigator.share({ title, files });
    } else await navigator.share({ title, url: link.value });
  } catch (e) {
    if (!(e instanceof DOMException && e.name === "AbortError"))
      notify.warn(
        "Partage indisponible. Copiez le lien ou téléchargez le QR code.",
      );
  }
}
</script>
<template>
  <section class="stack signup-invites">
    <h3>Invitations à l’inscription</h3>
    <small
      >Chaque lien permet de créer un seul compte pendant 7 jours. L’inscription
      ne donne pas accès à votre famille.</small
    >
    <PButton type="button" :loading="pending" @click="generate"
      ><QrCode />{{
        link ? "Générer une autre invitation" : "Créer un lien d’inscription"
      }}</PButton
    >
    <template v-if="link">
      <div ref="qr" class="qr" role="img" aria-label="QR code d’inscription">
        <QrcodeCanvas :value="link" :size="240" :margin="4" level="M" />
      </div>
      <InputText
        aria-label="Lien d’inscription"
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
    </template>
  </section>
</template>
<style scoped>
.signup-invites {
  padding-block: 16px;
  border-block: 1px solid var(--line);
}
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

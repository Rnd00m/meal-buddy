<script setup lang="ts">
import { ref } from "vue";
import InvitationShare from "./InvitationShare.vue";
import { QrCode } from "@lucide/vue";
import { useNotifications } from "@/composables/useNotifications";
import { issueSignupLink } from "./invitations";
const notify = useNotifications();
const link = ref("");
const pending = ref(false);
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
    <InvitationShare v-if="link" kind="signup" :link="link" />
  </section>
</template>
<style scoped>
.signup-invites {
  padding-block: 16px;
  border-block: 1px solid var(--line);
}
</style>

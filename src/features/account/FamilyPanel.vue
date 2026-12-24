<script setup lang="ts">
import { ref, onUnmounted } from "vue";
import InputText from "primevue/inputtext";
import { QrCode, UserMinus } from "@lucide/vue";
import { state, pendingAction } from "@/stores/cookbook";
import { send } from "@/stores/actions";
import { offline } from "@/pwa/pwa";
import { useNotifications } from "@/composables/useNotifications";
import { useDeleteConfirmation } from "@/composables/useDeleteConfirmation";
import InvitationShare from "./InvitationShare.vue";
import { familyCode, familyInvite, previewFamily } from "./invitations";
const emit = defineEmits<{ reset: [] }>();
const title = ref(""),
  link = ref(""),
  input = ref(""),
  checking = ref(false);
const notify = useNotifications();
const confirmDelete = useDeleteConfirmation();
function reset() {
  emit("reset");
}
function invite() {
  send<{ code: string }>(
    "invite",
    {},
    ({ code }) => (link.value = location.origin + "/#famille/" + code),
  );
}
onUnmounted(() => {
  checking.value = false;
});
async function preview() {
  checking.value = true;
  try {
    const preview = await previewFamily(familyCode(input.value));
    if (checking.value) familyInvite.value = preview;
  } catch (e) {
    notify.error((e as Error).message);
  } finally {
    checking.value = false;
  }
}
function removeMember(label: string) {
  const member = state.value.memberKeys?.[label];
  if (!member) return;
  confirmDelete({
    header: "Retirer ce membre ?",
    message:
      label +
      " retrouvera son espace personnel et n’aura plus accès aux recettes ni aux paniers de la famille.",
    acceptLabel: "Retirer de la famille",
    accept: () =>
      send("removeMember", { member }, () =>
        notify.success("Membre retiré de la famille"),
      ),
  });
}
function remove() {
  confirmDelete({
    header: "Supprimer la famille « " + state.value.family + " » ?",
    message:
      "Vous garderez les recettes et les paniers partagés. Les autres membres retrouveront leur espace personnel. Les invitations en attente seront annulées.",
    accept: () => send("deleteFamily", {}, reset),
  });
}
</script>
<template>
  <template v-if="familyInvite">
    <p v-if="state.family">
      Vous faites déjà partie de la famille « {{ state.family }} ». Vous ne
      pouvez appartenir qu’à une seule famille.
    </p>
    <template v-else>
      <p>
        Vous allez rejoindre la famille
        <strong>« {{ familyInvite.name }} »</strong>.
      </p>
      <small
        >Vous partagerez ses recettes, paniers et listes de courses. Votre
        espace personnel sera conservé à part.</small
      >
      <PButton
        :loading="pendingAction === 'join'"
        @click="send('join', { code: familyInvite.code }, reset)"
        >Accepter l’invitation</PButton
      >
    </template>
    <PButton variant="text" @click="familyInvite = undefined">Annuler</PButton>
  </template>
  <template v-else-if="state.family">
    <h3>{{ state.family }}</h3>
    <div v-for="member in state.members" :key="member" class="family-member">
      <span>{{ member }}</span>
      <PButton
        v-if="state.owner && state.memberKeys?.[member] && !offline"
        variant="text"
        rounded
        severity="danger"
        :aria-label="'Retirer ' + member"
        @click="removeMember(member)"
        ><template #icon><UserMinus /></template
      ></PButton>
    </div>
    <template v-if="!offline">
      <small
        >Chaque lien est valable 7 jours pour une seule personne.
        {{
          state.canInvite
            ? "La personne invitée pourra créer un compte ou se connecter pour rejoindre votre famille."
            : "La personne invitée doit déjà avoir un compte Meal Buddy."
        }}</small
      >
      <PButton
        type="button"
        :loading="pendingAction === 'invite'"
        @click="invite"
        ><QrCode />Créer un lien d’invitation</PButton
      >
      <InvitationShare v-if="link" kind="family" :link="link" />
      <PButton
        v-if="state.owner"
        severity="danger"
        variant="text"
        @click="remove"
        >Supprimer la famille</PButton
      >
      <PButton v-else variant="text" @click="send('leave', {}, reset)"
        >Quitter la famille et retrouver mon espace personnel</PButton
      >
    </template>
  </template>
  <template v-else>
    <form @submit.prevent="send('family', { title })">
      <label
        >Nom de la famille<InputText
          v-model="title"
          placeholder="Famille Martin"
          required
      /></label>
      <small>Votre carnet et vos paniers deviendront communs.</small>
      <PButton type="submit">Créer une famille</PButton>
    </form>
    <form @submit.prevent="preview">
      <label
        >Invitation<InputText
          v-model="input"
          placeholder="Collez votre lien"
          required
      /></label>
      <PButton type="submit" :loading="checking">Voir l’invitation</PButton>
    </form>
  </template>
</template>

<style scoped>
.family-member {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  overflow-wrap: anywhere;
}
.family-member button {
  flex-shrink: 0;
}
</style>

<script setup lang="ts">
import { signupToken, familyInvite } from "./invitations";
import { UserRole } from "@shared/enums/user-role.enum";
import AccountAccess from "./AccountAccess.vue";
import FamilyPanel from "./FamilyPanel.vue";
import SignupInvitations from "./SignupInvitations.vue";
import { offline } from "@/pwa/pwa";
import ScreenWakeSetting from "@/pwa/ScreenWakeSetting.vue";
import InstallApp from "@/pwa/InstallApp.vue";
import { useNotifications } from "@/composables/useNotifications";
import InputText from "primevue/inputtext";
import InputPassword from "primevue/inputpassword";
import IconField from "primevue/iconfield";
import { Circle, CircleCheck, Eye, EyeOff } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { passwordChecks, passwordMaxLength } from "@shared/password";
import {
  dialog,
  state,
  open,
  tab,
  pendingEdits,
  report,
} from "@/stores/cookbook";
import { send } from "@/stores/actions";
import { client } from "@/services/supabase";
import { useDeleteConfirmation } from "@/composables/useDeleteConfirmation";
import { sync } from "@/stores/session";
import { deleteAccount } from "@/api/account.api";
const confirmDelete = useDeleteConfirmation();
const deleting = ref(false);
function confirmAccountDeletion() {
  const expected = sync.space;
  if (pendingEdits.value.length)
    return notify.warn("Attendez la synchronisation du panier.");
  confirmDelete({
    header: "Supprimer mon compte Meal Buddy ?",
    message:
      "Votre carnet personnel sera supprimé. Les recettes familiales resteront dans la famille. La suppression de l’identité de connexion est différée.",
    accept: async () => {
      if (!expected || expected !== sync.space || pendingEdits.value.length)
        return;
      deleting.value = true;
      try {
        await deleteAccount(expected);
        await send("logout", {}, reset);
      } catch (e) {
        report(e);
      } finally {
        deleting.value = false;
      }
    },
  });
}
const email = ref(""),
  name = ref(""),
  password = ref("");
async function recover() {
  if (!email.value.trim())
    return notify.warn("Renseignez votre adresse e-mail.");
  const { error } = await client().auth.resetPasswordForEmail(
    email.value.trim(),
    { redirectTo: location.origin + "/" },
  );
  if (error) notify.error("Envoi impossible.");
  else notify.success("Si un compte existe, un lien vous sera envoyé.");
}
const notify = useNotifications();
const registering = computed(
  () =>
    dialog.value === "Inscription" &&
    (!!signupToken.value || !!familyInvite.value?.canSignup),
);
const masked = ref(true);
const checks = computed(() => passwordChecks(password.value));
const valid = computed(
  () => !registering.value || checks.value.every((check) => check.met),
);
watch(registering, () => {
  masked.value = true;
  password.value = "";
});
function login() {
  if (!valid.value) return;
  const registration = registering.value;
  send(
    registration ? "register" : "login",
    {
      email: email.value,
      password: password.value,
      name: name.value,
      signupInvitation: signupToken.value,
      familyInvitation: familyInvite.value?.code,
    },
    (result: { confirmEmail?: boolean }) => {
      if (registration) familyInvite.value = undefined;
      if (result.confirmEmail) {
        notify.warn(
          "Confirmez votre adresse avec le lien reçu par e-mail, puis connectez-vous.",
        );
        open("Connexion");
      } else open(familyInvite.value ? "Ma famille" : "");
    },
  );
}
function reset() {
  history.replaceState(null, "", "/");
  tab.value = "Recettes";
  open("");
}
</script>
<template>
  <form v-if="!state.userId" @submit.prevent="login">
    <p v-if="familyInvite">
      Invitation à rejoindre la famille
      <strong>« {{ familyInvite.name }} »</strong>.
      {{
        registering
          ? "Vous la rejoindrez dès la confirmation de votre adresse e-mail."
          : "Après connexion, vous pourrez accepter ou refuser."
      }}
    </p>
    <p v-else-if="registering">
      Créez votre compte avec cette invitation à usage unique. Vous devrez
      confirmer votre adresse e-mail.
    </p>
    <p v-else>
      Connectez-vous pour enregistrer vos recettes et préparer vos paniers.
    </p>
    <label v-if="registering"
      >Pseudo<InputText required v-model="name" autocomplete="nickname"
    /></label>
    <label
      >Adresse e-mail<InputText
        type="email"
        required
        v-model="email"
        autocomplete="email"
    /></label>
    <div class="field">
      <label for="account-password">Mot de passe</label>
      <IconField class="password-field">
        <InputPassword
          id="account-password"
          v-model="password"
          :mask="masked"
          fluid
          required
          :maxlength="passwordMaxLength"
          :autocomplete="registering ? 'new-password' : 'current-password'"
          :aria-describedby="registering ? 'password-checks' : undefined"
        />
        <PButton
          type="button"
          variant="text"
          rounded
          :aria-label="
            masked ? 'Afficher le mot de passe' : 'Masquer le mot de passe'
          "
          @click="masked = !masked"
        >
          <template #icon><Eye v-if="masked" /><EyeOff v-else /></template>
        </PButton>
      </IconField>
      <ul v-if="registering" id="password-checks" aria-live="polite">
        <li
          v-for="check in checks"
          :key="check.label"
          :class="{ met: check.met }"
        >
          <CircleCheck v-if="check.met" aria-hidden="true" />
          <Circle v-else aria-hidden="true" />
          <span class="sr-only"
            >{{ check.met ? "Validé" : "Manquant" }} —
          </span>
          {{ check.label }}
        </li>
      </ul>
    </div>
    <PButton v-if="!registering" type="button" variant="text" @click="recover"
      >Mot de passe oublié ?</PButton
    >
    <PButton type="submit" :disabled="!valid">{{
      registering
        ? familyInvite
          ? "Créer mon compte et rejoindre la famille"
          : "Créer mon compte"
        : "Se connecter"
    }}</PButton>
    <PButton
      v-if="registering"
      variant="text"
      type="button"
      @click="open('Connexion')"
      >Déjà inscrit ? Se connecter</PButton
    >
    <PButton
      v-else-if="familyInvite?.canSignup"
      variant="text"
      type="button"
      @click="open('Inscription')"
      >Créer mon compte</PButton
    >
    <small v-else-if="familyInvite"
      >Cette invitation est réservée aux personnes qui ont déjà un compte Meal
      Buddy.</small
    >
    <small v-else
      >Inscription sur invitation uniquement. Ouvrez votre lien ou scannez votre
      QR code pour créer un compte.</small
    >
  </form>
  <div v-else class="stack">
    <p>
      {{ state.name }}<span v-if="state.email"> · {{ state.email }}</span>
    </p>
    <SignupInvitations v-if="state.canInvite && !offline && !familyInvite" />
    <AccountAccess v-if="state.role === UserRole.ADMIN && !offline" />
    <FamilyPanel @reset="reset" />
    <PButton
      severity="danger"
      variant="text"
      :disabled="offline || deleting"
      @click="confirmAccountDeletion"
      >Supprimer mon compte</PButton
    >
    <PButton variant="text" @click="send('logout', {}, reset)"
      >Se déconnecter</PButton
    >
  </div>
  <ScreenWakeSetting v-if="!registering" />
  <InstallApp v-if="!registering" />
</template>

<style scoped>
.password-field input {
  padding-right: 3rem;
}
.password-field button {
  position: absolute;
  right: 4px;
  top: 50%;
  transform: translateY(-50%);
}
#password-checks {
  list-style: none;
  margin: 4px 0 0;
  padding: 0;
  display: grid;
  gap: 6px;
  font-weight: 400;
  color: var(--p-text-muted-color);
}
#password-checks li {
  display: flex;
  align-items: center;
  gap: 8px;
}
#password-checks svg {
  width: 16px;
  height: 16px;
}
#password-checks .met {
  color: var(--green);
  font-weight: 600;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
</style>

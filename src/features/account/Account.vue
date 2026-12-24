<script setup lang="ts">
import { signupToken } from "./signupInvitation";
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
import { dialog, state, open, tab } from "@/stores/cookbook";
import { send } from "@/stores/actions";
const email = ref(""),
  name = ref(""),
  password = ref(""),
  title = ref(""),
  link = ref("");
const notify = useNotifications();
const code = ref(
  /^#[a-f0-9-]{36}$/.test(location.hash) ? location.hash.slice(1) : "",
);
const registering = computed(
  () => dialog.value === "Inscription" && !!signupToken.value,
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
  send(
    registering.value ? "register" : "login",
    {
      email: email.value,
      password: password.value,
      name: name.value,
      signupInvitation: signupToken.value,
    },
    (result: { confirmEmail?: boolean }) => {
      if (result.confirmEmail) {
        notify.warn(
          "Confirmez votre adresse avec le lien reçu par e-mail, puis connectez-vous.",
        );
        open("Connexion");
      } else open(code.value ? "Ma famille" : "");
    },
  );
}
function invite() {
  send<{ code: string }>(
    "invite",
    { email: email.value },
    (r) => (link.value = location.origin + "/#" + r.code),
  );
}
function reset() {
  history.replaceState(null, "", "/");
  tab.value = "Recettes";
  open("");
}
</script>
<template>
  <form v-if="!state.email" @submit.prevent="login">
    <p v-if="registering">
      Créez votre compte avec cette invitation à usage unique. Vous devrez
      confirmer votre adresse e-mail.
    </p>
    <p v-else-if="code">
      Utilisez l’adresse invitée pour rejoindre la famille.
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
    <PButton type="submit" :disabled="!valid">{{
      registering ? "Créer mon compte" : "Se connecter"
    }}</PButton>
    <PButton
      v-if="registering"
      variant="text"
      type="button"
      @click="open('Connexion')"
      >Déjà inscrit ? Se connecter</PButton
    >
    <small v-else
      >Inscription sur invitation uniquement. Ouvrez votre lien ou scannez votre
      QR code pour créer un compte.</small
    >
  </form>
  <div v-else class="stack">
    <p>{{ state.name }} · {{ state.email }}</p>
    <SignupInvitations v-if="state.canInvite && !offline" />
    <template v-if="state.family">
      <h3>{{ state.family }}</h3>
      <div v-for="member in state.members" :key="member">{{ member }}</div>
      <form @submit.prevent="invite">
        <label
          >Inviter un membre déjà inscrit<InputText
            v-model="email"
            type="email"
            placeholder="Adresse e-mail"
            required /></label
        ><PButton type="submit">Créer un lien d’invitation</PButton>
      </form>
      <label v-if="link"
        >Lien à transmettre · valide 7 jours<InputText
          readonly
          :model-value="link"
          @focus="($event.target as HTMLInputElement).select()"
      /></label>
      <PButton
        variant="text"
        v-if="!state.owner"
        @click="send('leave', {}, reset)"
      >
        Quitter la famille et retrouver mon espace personnel
      </PButton>
    </template>
    <template v-else>
      <form v-if="!code" @submit.prevent="send('family', { title })">
        <label
          >Nom de la famille<InputText
            v-model="title"
            placeholder="Famille Martin"
            required /></label
        ><small>Votre carnet et vos paniers deviendront communs.</small
        ><PButton type="submit">Créer une famille</PButton>
      </form>
      <form
        @submit.prevent="send('join', { code: code.split('#').pop() }, reset)"
      >
        <label
          >Invitation<InputText
            v-model="code"
            placeholder="Collez votre lien"
            required /></label
        ><small
          >Votre espace personnel sera conservé à part pendant votre
          adhésion.</small
        ><PButton type="submit">Accepter l’invitation</PButton>
      </form>
    </template>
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

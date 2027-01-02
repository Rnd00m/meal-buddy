<script setup lang="ts">
import { ref } from "vue";
import { Download } from "@lucide/vue";
import { installed, installPrompt, isProduction } from "./pwa";

const help = ref(false);
async function install() {
  const request = installPrompt.value;
  if (!request) {
    help.value = !help.value;
    return;
  }
  installPrompt.value = undefined;
  try {
    await request.prompt();
  } catch {
    help.value = true;
  }
}
</script>
<template>
  <div v-if="isProduction && !installed" class="install">
    <PButton variant="text" type="button" @click="install">
      <Download /> Installer Meal Buddy
    </PButton>
    <p v-if="help" role="status">
      Sur iPhone ou iPad, ouvrez Meal Buddy dans Safari, puis choisissez «
      Partager » et « Sur l’écran d’accueil ». Sur Android ou ordinateur,
      cherchez « Installer » dans le menu du navigateur ou dans la barre
      d’adresse.
    </p>
  </div>
</template>
<style scoped>
.install {
  margin-top: 12px;
  text-align: center;
}
.install p {
  font-size: 14px;
  text-align: left;
}
</style>

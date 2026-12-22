<script setup lang="ts">
import { watch, ref, onUnmounted } from "vue";
import { WifiOff, RefreshCw, CloudCheck } from "@lucide/vue";
import Message from "primevue/message";
import { offline } from "./pwa";
import { pendingEdits, state } from "@/stores/cookbook";
import { storageWarning, syncing, saving } from "@/stores/basketQueue";
import { reconnect } from "@/stores/session";

const returning = ref(false);
let timer: number | undefined;
watch(offline, (lost, wasOffline) => {
  clearTimeout(timer);
  returning.value = wasOffline && !lost;
});
watch([returning, syncing, pendingEdits], () => {
  if (returning.value && !syncing.value && !pendingEdits.value.length) {
    clearTimeout(timer);
    timer = window.setTimeout(() => (returning.value = false), 3500);
  }
});
onUnmounted(() => clearTimeout(timer));
</script>
<template>
  <Message v-if="storageWarning" severity="warn" :closable="false">
    Stockage local indisponible. Gardez cette page ouverte jusqu’à la
    synchronisation.
  </Message>
  <Message v-if="offline" severity="warn" :closable="false">
    <span class="connection"
      ><WifiOff /> Hors connexion ·
      <template v-if="!state.email"
        >Connectez-vous une première fois pour charger votre carnet.</template
      >
      <template v-else-if="saving">Enregistrement sur cet appareil…</template>
      <template v-else-if="pendingEdits.length"
        >{{ pendingEdits.length }} modification{{
          pendingEdits.length > 1 ? "s" : ""
        }}
        en attente</template
      >
      <template v-else>Paniers et courses disponibles</template>
      <PButton unstyled aria-label="Réessayer la connexion" @click="reconnect"
        ><RefreshCw
      /></PButton>
    </span>
  </Message>
  <Message
    v-else-if="returning"
    :severity="syncing || pendingEdits.length ? 'info' : 'success'"
    :closable="false"
  >
    <span class="connection" v-if="syncing || pendingEdits.length"
      ><RefreshCw />Connexion rétablie · Synchronisation…</span
    >
    <span class="connection" v-else
      ><CloudCheck />Connexion rétablie · Carnet synchronisé</span
    >
  </Message>
</template>
<style scoped>
.connection {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
}
.connection button {
  padding: 4px;
}
</style>

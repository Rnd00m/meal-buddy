<script setup lang="ts">
import { computed, onMounted, watch } from "vue";
import { WifiOff, RefreshCw, CloudCheck } from "@lucide/vue";
import Toast from "primevue/toast";
import { useToast } from "primevue/usetoast";
import { useNotifications } from "@/composables/useNotifications";
import { offline } from "./pwa";
import { pendingEdits, state } from "@/stores/cookbook";
import { storageWarning, syncing, saving } from "@/stores/basketQueue";
import { reconnect } from "@/stores/session";

const group = "connection";
const toast = useToast();
const notify = useNotifications();
const waiting = computed(
  () => !!(saving.value || syncing.value || pendingEdits.value.length),
);
const offlineDetail = computed(() => {
  if (!state.value.email)
    return "Connectez-vous une première fois pour charger votre carnet.";
  if (saving.value) return "Enregistrement sur cet appareil…";
  const count = pendingEdits.value.length;
  if (!count) return "Paniers et courses disponibles";
  return (
    count + (count > 1 ? " modifications" : " modification") + " en attente"
  );
});

function show(severity: "warn" | "info" | "success", summary: string) {
  toast.removeGroup(group);
  toast.add({
    group,
    severity,
    summary,
    life: severity === "success" ? 3500 : 6500,
  });
}

// The Toast host must be mounted before reporting an offline startup.
onMounted(() => {
  let returning = false;
  watch(
    [offline, waiting],
    ([lost, pending], [wasOffline]) => {
      if (lost) {
        returning = false;
        if (!wasOffline) show("warn", "Hors connexion");
      } else if (wasOffline || returning) {
        returning = pending;
        if (pending) show("info", "Connexion rétablie · Synchronisation…");
        else
          show(
            "success",
            state.value.email
              ? "Connexion rétablie · Carnet synchronisé"
              : "Connexion rétablie",
          );
      }
    },
    { immediate: true },
  );
  watch(
    storageWarning,
    (unavailable) => {
      if (unavailable)
        notify.warn(
          "Stockage local indisponible. Gardez cette page ouverte jusqu’à la synchronisation.",
        );
    },
    { immediate: true },
  );
});
</script>

<template>
  <Toast
    :group="group"
    position="top-center"
    :base-z-index="2000"
    class="connection-toast"
  >
    <template #message="{ message }">
      <div class="connection">
        <template v-if="message.severity === 'warn'">
          <WifiOff aria-hidden="true" />
          <div>
            <strong>{{ message.summary }}</strong><br />{{ offlineDetail }}
          </div>
          <PButton
            type="button"
            variant="text"
            rounded
            aria-label="Réessayer la connexion"
            @click="reconnect"
          >
            <template #icon><RefreshCw /></template>
          </PButton>
        </template>
        <template v-else>
          <CloudCheck
            v-if="message.severity === 'success'"
            aria-hidden="true"
          />
          <RefreshCw v-else aria-hidden="true" />
          {{ message.summary }}
        </template>
      </div>
    </template>
  </Toast>
</template>
<style scoped>
:global(.connection-toast.p-toast-top-center) {
  /* PrimeVue sets the toast offset inline. */
  top: calc(var(--safe-top) + var(--menu-height, 0px) + 6px) !important;
}
:global(.connection-toast .p-toast-message-content) {
  padding: 6px 10px;
  align-items: center;
  gap: 4px;
}
.connection {
  display: flex;
  align-items: center;
  flex: 1;
  gap: 8px;
  font-size: 14px;
  line-height: 1.25;
}
.connection svg,
.connection button {
  flex-shrink: 0;
}
.connection button {
  margin-left: auto;
}
@media (max-width: 380px) {
  .connection > svg {
    display: none;
  }
  .connection {
    font-size: 13px;
  }
}
</style>

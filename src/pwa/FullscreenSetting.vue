<script setup lang="ts">
import { onUnmounted, ref } from "vue";
import { Maximize, Minimize } from "@lucide/vue";
import { useNotifications } from "@/composables/useNotifications";

const supported = document.fullscreenEnabled;
const active = ref(!!document.fullscreenElement);
const pending = ref(false);
const notify = useNotifications();

function sync() {
  active.value = !!document.fullscreenElement;
}
document.addEventListener("fullscreenchange", sync);
onUnmounted(() => document.removeEventListener("fullscreenchange", sync));

async function toggle() {
  if (pending.value) return;
  pending.value = true;
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else
      await document.documentElement.requestFullscreen({
        navigationUI: "show",
      });
  } catch {
    notify.warn("Impossible de changer le mode plein écran sur cet appareil.");
  } finally {
    sync();
    pending.value = false;
  }
}
</script>
<template>
  <div v-if="supported" class="fullscreen-setting">
    <PButton
      type="button"
      variant="outlined"
      :loading="pending"
      @click="toggle"
    >
      <template #icon><Minimize v-if="active" /><Maximize v-else /></template>
      {{ active ? "Quitter le plein écran" : "Activer le plein écran" }}
    </PButton>
    <small
      >La barre de navigation reste visible si le navigateur le permet.</small
    >
  </div>
</template>
<style scoped>
.fullscreen-setting {
  display: grid;
  gap: 6px;
  margin-top: 16px;
}
small {
  color: var(--p-text-muted-color);
  line-height: 1.45;
}
</style>

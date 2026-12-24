<script setup lang="ts">
import { Lightbulb, LightbulbOff } from "@lucide/vue";
import ToggleSwitch from "primevue/toggleswitch";
import { active, enabled, supported } from "./screenWakeLock";
defineProps<{ compact?: boolean }>();
const label = "Garder l’écran allumé";
</script>

<template>
  <template v-if="compact">
    <PButton
      v-if="supported"
      type="button"
      class="wake-button"
      rounded
      :variant="enabled ? undefined : 'text'"
      :aria-label="label"
      :aria-pressed="enabled"
      :title="enabled ? 'Autoriser la mise en veille' : label"
      @click="enabled = !enabled"
    >
      <template #icon
        ><Lightbulb v-if="active" /><LightbulbOff v-else
      /></template>
    </PButton>
  </template>
  <div v-else class="wake-setting">
    <label for="keep-screen-on">{{ label }}</label>
    <ToggleSwitch
      input-id="keep-screen-on"
      :dt="{
        root: { width: '2.75rem', height: '1.625rem' },
        handle: { size: '1.125rem' },
      }"
      v-model="enabled"
      :disabled="!supported"
      :pt="{ input: { 'aria-describedby': 'wake-hint' } }"
    />
    <small id="wake-hint" role="status">
      <template v-if="!supported">Indisponible dans ce navigateur.</template>
      <template v-else-if="enabled && !active"
        >L’écran peut se mettre en veille. Désactivez puis réactivez pour
        réessayer.</template
      >
      <template v-else
        >Sur cet appareil, tant que Meal Buddy est au premier plan.</template
      >
    </small>
  </div>
</template>
<style scoped>
.wake-setting {
  display: grid;
  grid-template-columns: minmax(0, 1fr) max-content;
  align-items: center;
  gap: 4px 12px;
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px solid var(--line);
}
.wake-setting small {
  grid-column: 1 / -1;
  line-height: 1.45;
  color: var(--p-text-muted-color);
}
.wake-button {
  flex-shrink: 0;
}
</style>

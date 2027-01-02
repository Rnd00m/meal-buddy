<script setup lang="ts">
import { Minus, Plus } from "@lucide/vue";
defineProps<{ disabled?: boolean }>();
const count = defineModel<number>({ required: true });
</script>

<template>
  <div class="portions" role="group" aria-label="Nombre de personnes">
    <PButton
      unstyled
      type="button"
      aria-label="Retirer une personne"
      :disabled="disabled || count <= 1"
      @click="count--"
    >
      <Minus />
    </PButton>
    <span aria-live="polite">{{ count }} pers.</span>
    <PButton
      unstyled
      type="button"
      aria-label="Ajouter une personne"
      :disabled="disabled || count >= 999"
      @click="count++"
    >
      <Plus />
    </PButton>
  </div>
</template>

<style scoped>
.portions {
  display: inline-flex;
  align-items: center;
  background: var(--subtle-background);
  border-radius: 22px;
  color: var(--green);
  font-size: 14px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
button {
  width: 35px;
  height: 36px;
  border-radius: 50%;
}
button:enabled:hover {
  background: var(--accent-soft);
}
button svg {
  width: 16px;
  height: 16px;
}
</style>

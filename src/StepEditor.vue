<script setup lang="ts">
import Textarea from "primevue/textarea";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "@lucide/vue";
const steps = defineModel<string[]>({ required: true });

function move(index: number, offset: number) {
  const next = [...steps.value];
  const [step] = next.splice(index, 1);
  next.splice(index + offset, 0, step);
  steps.value = next;
}
</script>

<template>
  <strong>Préparation</strong>
  <div v-for="(_, index) in steps" :key="index" class="step">
    <div class="row spread">
      <label :for="'step-' + index">Étape {{ index + 1 }}</label>
      <div class="controls">
        <PButton
          v-if="steps.length > 1"
          type="button"
          variant="text"
          :aria-label="'Monter l’étape ' + (index + 1)"
          :disabled="!index"
          @click="move(index, -1)"
          ><ArrowUp
        /></PButton>
        <PButton
          v-if="steps.length > 1"
          type="button"
          variant="text"
          :aria-label="'Descendre l’étape ' + (index + 1)"
          :disabled="index === steps.length - 1"
          @click="move(index, 1)"
          ><ArrowDown
        /></PButton>
        <PButton
          type="button"
          variant="text"
          severity="danger"
          :aria-label="'Supprimer l’étape ' + (index + 1)"
          @click="steps.splice(index, 1)"
          ><Trash2
        /></PButton>
      </div>
    </div>
    <Textarea
      :id="'step-' + index"
      v-model="steps[index]"
      auto-resize
      rows="2"
      placeholder="Décrivez cette étape…"
    />
  </div>
  <PButton type="button" variant="text" @click="steps.push('')"
    ><Plus /> Ajouter une étape</PButton
  >
</template>

<style scoped>
.controls {
  display: flex;
}
.controls .p-button {
  padding: 8px;
}
.step {
  display: grid;
  gap: 4px;
}
</style>

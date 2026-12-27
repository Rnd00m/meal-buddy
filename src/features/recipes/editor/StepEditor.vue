<script setup lang="ts">
import ReorderList from "@/components/ReorderList.vue";
import { moveItem } from "@/utils/moveItem";
import Textarea from "primevue/textarea";
import { Plus, Trash2 } from "@lucide/vue";

const steps = defineModel<{ id: string; text: string }[]>({ required: true });
defineEmits<{ add: [] }>();

function move(from: number, to: number) {
  steps.value = moveItem(steps.value, from, to);
}
</script>

<template>
  <strong>Préparation</strong>
  <ReorderList
    v-slot="{ item, index }"
    class="recipe-reorder"
    :items="steps"
    :item-key="(step) => step.id"
    :item-label="(_, index) => 'l’étape ' + (index + 1)"
    allow-offline
    @move="move"
  >
    <div class="step">
      <label :for="'step-' + index">Étape {{ index + 1 }}</label>
      <Textarea
        :id="'step-' + index"
        v-model="item.text"
        auto-resize
        rows="2"
        placeholder="Décrivez cette étape…"
      />
    </div>
    <PButton
      type="button"
      variant="text"
      severity="danger"
      :aria-label="'Supprimer l’étape ' + (index + 1)"
      @click="steps.splice(index, 1)"
      ><Trash2
    /></PButton>
  </ReorderList>
  <PButton type="button" variant="text" @click="$emit('add')"
    ><Plus /> Ajouter une étape</PButton
  >
</template>

<style scoped>
.step {
  flex: 1;
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 4px;
}
@media (max-width: 760px) {
  .step {
    display: contents;
  }
  .step textarea {
    grid-area: 2 / 1 / 3 / -1;
    width: 100%;
    min-width: 0;
  }
}
</style>

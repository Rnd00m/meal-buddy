<script setup lang="ts">
import { Check } from "@lucide/vue";
import { palette } from "./palette";
const color = defineModel<string>({ required: true });
</script>
<template>
  <div class="palette" role="group" aria-label="Couleur du tag">
    <PButton
      v-for="{ hex, name } in palette"
      :key="hex"
      unstyled
      type="button"
      :aria-label="name"
      :aria-pressed="color === hex"
      :style="{ '--tag-color': hex }"
      @click="color = hex"
    >
      <Check v-if="color === hex" />
    </PButton>
    <input v-model="color" type="color" aria-label="Couleur personnalisée" />
  </div>
</template>
<style scoped>
.palette {
  display: flex;
  align-items: center;
}
.palette {
  justify-content: space-between;
  gap: 3px;
  padding: 3px;
}
.palette button,
.palette input {
  width: min(8vw, 33px);
  aspect-ratio: 1;
  border: 0;
  padding: 0;
  cursor: pointer;
}
.palette button {
  display: grid;
  place-items: center;
  background: var(--tag-color);
  border-radius: 50%;
  color: white;
}
.palette [aria-pressed="true"] {
  outline: 2px solid var(--green);
  outline-offset: 2px;
}
</style>

<script setup lang="ts">
import { ref, nextTick } from "vue";
import { clean } from "@shared/text";
import { basket } from "@/stores/cookbook";
import { queueEdit } from "@/stores/basketQueue";
import { useNotifications } from "@/composables/useNotifications";

const props = defineProps<{ original: string; text: string }>();
const notify = useNotifications();
const draft = ref<string>();
const input = ref<HTMLInputElement>();
async function edit() {
  draft.value = props.original;
  await nextTick();
  input.value?.focus();
}
function save() {
  const name = draft.value?.normalize("NFC").trim().replace(/\s+/g, " ");
  draft.value = undefined;
  if (!name || name === props.original) return;
  if (
    basket.value?.manualItems?.some(
      (n) => n !== props.original && clean(n) === clean(name),
    )
  ) {
    notify.warn("Cet article est déjà dans la liste.");
    return;
  }
  void queueEdit({ kind: "renameItem", original: props.original, name });
}
</script>
<template>
  <button v-if="draft === undefined" type="button" class="name" @click="edit">
    {{ text }}
  </button>
  <input
    v-else
    ref="input"
    v-model="draft"
    class="name"
    aria-label="Nom de l’article"
    maxlength="120"
    @blur="save"
    @keydown.enter.prevent="input?.blur()"
    @keydown.esc.stop.prevent="draft = undefined"
  />
</template>
<style scoped>
.name {
  min-width: 0;
  flex: 1;
  min-height: 32px;
  text-align: left;
  justify-content: flex-start;
  overflow-wrap: anywhere;
  cursor: text;
}
input.name {
  border: 0;
  background: transparent;
  padding: 0;
  text-decoration: none;
  color: inherit;
  outline: none;
  box-shadow: inset 0 -2px var(--orange);
  font-size: 16px;
}
</style>

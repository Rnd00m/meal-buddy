<script setup lang="ts">
import AutoComplete from "primevue/autocomplete";
import { ref } from "vue";

defineProps<{
  label: string;
  required?: boolean;
  suggest: (query: string) => string[];
}>();
const value = defineModel<string>({ required: true });
const suggestions = ref<string[]>([]);
</script>

<template>
  <AutoComplete
    v-model="value"
    :aria-label="label"
    :placeholder="label"
    :input-props="{ required, autocapitalize: 'none', autocorrect: 'off' }"
    :suggestions="suggestions"
    :delay="100"
    fluid
    @complete="suggestions = suggest($event.query)"
  />
</template>

<script setup lang="ts">
import Dialog from "primevue/dialog";

defineProps<{ header?: string }>();
</script>

<template>
  <Dialog modal dismissable-mask :header="header">
    <template #header="{ headerId, class: titleClass }">
      <span :id="headerId" :class="titleClass" tabindex="-1" autofocus>
        {{ header }}
      </span>
    </template>
    <slot />
  </Dialog>
</template>

<style scoped>
/* Initial focus announces the title. Tab still highlights interactive controls. */
.p-dialog-title:focus {
  outline: none;
}
</style>

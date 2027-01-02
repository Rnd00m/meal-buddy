<script setup lang="ts">
import Dialog from "primevue/dialog";
import ProgressSpinner from "primevue/progressspinner";

defineProps<{ header?: string; loadingLabel?: string }>();
</script>

<template>
  <Dialog
    modal
    :dismissable-mask="!loadingLabel"
    :closable="!loadingLabel"
    :close-on-escape="!loadingLabel"
    :header="header"
    :class="{ 'modal-loading': loadingLabel }"
    :content-props="{
      inert: loadingLabel ? true : undefined,
      'aria-busy': !!loadingLabel,
    }"
  >
    <template #header="{ headerId, class: titleClass }">
      <span :id="headerId" :class="titleClass" tabindex="-1" autofocus>
        {{ header }}
      </span>
      <div
        v-if="loadingLabel"
        class="modal-progress"
        role="status"
        @mousedown.stop
      >
        <ProgressSpinner aria-hidden="true" :stroke-width="4" />
        <strong>{{ loadingLabel }}</strong>
      </div>
    </template>
    <slot />
  </Dialog>
</template>

<style scoped>
/* Initial focus announces the title. Tab still highlights interactive controls. */
.p-dialog-title:focus {
  outline: none;
}
:global(.p-dialog.modal-loading) {
  position: relative;
}
.modal-progress {
  position: absolute;
  inset: 0;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 16px;
  text-align: center;
  background: color-mix(in srgb, var(--p-dialog-background) 92%, transparent);
  border-radius: var(--p-dialog-border-radius);
  cursor: progress;
}
.modal-progress .p-progressspinner {
  width: 44px;
  height: 44px;
}
</style>

<script setup lang="ts">
import { computed, ref, useId } from "vue";
import Menu from "primevue/menu";
import { SunMoon, Sun, Moon, Monitor, Check } from "@lucide/vue";
import { appearance, setAppearance } from "@/styles/appearance";

const menu = ref<InstanceType<typeof Menu>>();
const id = useId();
const open = ref(false);
const choices = [
  { key: "light", label: "Clair", symbol: Sun },
  { key: "dark", label: "Sombre", symbol: Moon },
  { key: "system", label: "Système", symbol: Monitor },
] as const;
const items = choices.map(({ key, label, symbol }) => ({
  key,
  label,
  symbol,
  command: () => setAppearance(key),
}));
const title = computed(
  () =>
    "Thème · " + choices.find((item) => item.key === appearance.value)?.label,
);
</script>
<template>
  <PButton
    type="button"
    class="theme-button"
    rounded
    variant="text"
    :aria-label="title"
    :title="title"
    aria-haspopup="menu"
    :aria-controls="id"
    :aria-expanded="open"
    @click="menu?.toggle($event)"
  >
    <template #icon><SunMoon aria-hidden="true" /></template>
  </PButton>
  <Menu
    ref="menu"
    :id="id"
    popup
    :model="items"
    aria-label="Thème"
    @show="open = true"
    @hide="open = false"
    :pt="{
      item: ({ context }) => ({
        role: 'menuitemradio',
        'aria-checked': context.item.key === appearance,
      }),
    }"
  >
    <template #item="{ item, props }">
      <a v-bind="props.action" class="theme-option">
        <component :is="item.symbol" aria-hidden="true" />{{ item.label }}
        <Check
          v-if="item.key === appearance"
          class="selected"
          aria-hidden="true"
        />
      </a>
    </template>
  </Menu>
</template>
<style scoped>
.theme-button.p-button {
  flex: none;
  width: var(--control-height);
  height: var(--control-height);
}
.theme-option {
  min-height: var(--control-height);
  gap: 10px;
}
.selected {
  margin-left: auto;
  color: var(--orange);
}
</style>

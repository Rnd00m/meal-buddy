<script setup lang="ts">
import {
  BookOpen,
  ChefHat,
  ShoppingBasket,
  ShoppingCart,
  UserRound,
} from "@lucide/vue";
import Tabs from "primevue/tabs";
import TabList from "primevue/tablist";
import Tab from "primevue/tab";
import TabPanel from "primevue/tabpanel";
import { dialog, tab } from "./store";

defineProps<{ accountLabel: string }>();
defineEmits<{ account: [] }>();
const pages = [
  ["Recettes", BookOpen],
  ["Paniers", ShoppingBasket],
  ["Courses", ShoppingCart],
] as const;

let start: Touch | undefined;
function startSwipe(event: TouchEvent) {
  start = undefined;
  if (
    !window.matchMedia("(max-width: 760px)").matches ||
    dialog.value ||
    event.touches.length !== 1
  )
    return;
  if (
    event.target instanceof Element &&
    event.target.closest(
      ".filters, input, textarea, select, [role=combobox], [contenteditable]",
    )
  )
    return;
  start = event.touches[0];
}
function endSwipe(event: TouchEvent) {
  const origin = start;
  start = undefined;
  const end = event.changedTouches[0];
  if (!origin || dialog.value || !end || end.identifier !== origin.identifier)
    return;
  const dx = end.clientX - origin.clientX;
  const dy = end.clientY - origin.clientY;
  if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
  const index = pages.findIndex(([title]) => title === tab.value);
  const next = pages[index - Math.sign(dx)];
  if (next) {
    tab.value = next[0];
    window.scrollTo(0, 0);
  }
}
</script>
<template>
  <Tabs
    v-model:value="tab"
    lazy
    class="pages"
    @touchstart.passive="startSwipe"
    @touchend.passive="endSwipe"
    @touchcancel="start = undefined"
  >
    <header>
      <div class="wrap bar">
        <PButton unstyled class="logo" @click="tab = 'Recettes'">
          <span><ChefHat /></span>Meal Buddy
        </PButton>
        <TabList
          class="page-nav"
          :pt="{ content: { 'aria-label': 'Navigation principale' } }"
        >
          <Tab v-for="[title, icon] in pages" :key="title" :value="title">
            <component :is="icon" />{{ title }}
          </Tab>
        </TabList>
        <PButton
          unstyled
          class="account"
          :aria-label="accountLabel"
          @click="$emit('account')"
        >
          <UserRound /><span>{{ accountLabel }}</span>
        </PButton>
      </div>
    </header>
    <main class="wrap">
      <TabPanel v-for="[title] in pages" :key="title" :value="title">
        <slot v-if="title === 'Recettes'" />
        <slot v-else name="planner" />
      </TabPanel>
    </main>
  </Tabs>
</template>

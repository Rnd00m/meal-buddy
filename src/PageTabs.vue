<script setup lang="ts">
import {
  BookOpen,
  ChefHat,
  ShoppingBasket,
  ShoppingCart,
  UserRound,
} from "@lucide/vue";
import { ref, watch } from "vue";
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

const track = ref<HTMLElement>();
const preview = ref("");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
let start: Touch | undefined;
let animation: Animation | undefined;

function resetSwipe() {
  start = undefined;
  animation?.cancel();
  animation = undefined;
  preview.value = "";
  track.value?.style.removeProperty("transform");
}
watch([tab, dialog], resetSwipe);

function startSwipe(event: TouchEvent) {
  if (animation) return;
  start = undefined;
  if (event.touches.length !== 1) return resetSwipe();
  if (!window.matchMedia("(max-width: 760px)").matches || dialog.value) return;
  if (
    event.target instanceof Element &&
    event.target.closest(
      ".filters, input, textarea, select, [role=combobox], [contenteditable]",
    )
  )
    return;
  start = event.touches[0];
}

function moveSwipe(event: TouchEvent) {
  const point = event.touches[0];
  const el = track.value;
  if (!start || !el || point.identifier !== start.identifier) return;
  const dx = point.clientX - start.clientX;
  const dy = point.clientY - start.clientY;
  if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 10) return resetSwipe();
  if (Math.abs(dx) < 8 && !preview.value) return;
  const next = adjacent(dx);
  if (!next || reducedMotion.matches) {
    preview.value = "";
    el.style.removeProperty("transform");
    return;
  }
  if (preview.value !== next) {
    preview.value = next;
    el.style.setProperty("--side", dx < 0 ? "100%" : "-100%");
    el.style.setProperty(
      "--offset",
      Math.max(0, -el.getBoundingClientRect().top) + "px",
    );
  }
  el.style.transform = "translateX(" + dx + "px)";
}

function adjacent(dx: number) {
  const index = pages.findIndex(([title]) => title === tab.value);
  return dx ? pages[index - Math.sign(dx)]?.[0] : undefined;
}

async function endSwipe(event: TouchEvent) {
  const origin = start;
  start = undefined;
  const end = event.changedTouches[0];
  if (!origin || !end || end.identifier !== origin.identifier) return;
  const dx = end.clientX - origin.clientX;
  const dy = end.clientY - origin.clientY;
  const next =
    Math.abs(dx) >= Math.max(60, Math.abs(dy) * 1.5) ? adjacent(dx) : undefined;
  const el = track.value;
  if (el && preview.value && !reducedMotion.matches) {
    const target = next ? Math.sign(dx) * 100 : 0;
    animation = el.animate(
      [
        { transform: el.style.transform },
        { transform: "translateX(" + target + "%)" },
      ],
      { duration: 220, easing: "cubic-bezier(.22,.75,.3,1)", fill: "forwards" },
    );
    try {
      await animation.finished;
    } catch {
      return;
    }
  }
  resetSwipe();
  if (next) {
    tab.value = next;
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
    @touchmove.passive="moveSwipe"
    @touchend.passive="endSwipe"
    @touchcancel="resetSwipe"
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
    <main class="page-viewport">
      <div ref="track" class="page-track">
        <TabPanel
          v-for="[title] in pages"
          :key="title"
          :value="title"
          class="wrap"
        >
          <slot v-if="title === 'Recettes'" />
          <slot v-else name="planner" :page="title" />
        </TabPanel>
        <div v-if="preview" class="page-preview" inert aria-hidden="true">
          <div class="wrap">
            <slot v-if="preview === 'Recettes'" />
            <slot v-else name="planner" :page="preview" />
          </div>
        </div>
      </div>
    </main>
  </Tabs>
</template>

<style scoped>
.page-viewport {
  overflow: clip;
  flex: 1;
}
.page-track {
  position: relative;
}
.page-preview {
  position: absolute;
  left: var(--side);
  top: var(--offset);
  width: 100%;
}
</style>

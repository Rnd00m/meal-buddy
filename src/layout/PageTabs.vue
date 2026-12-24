<script setup lang="ts">
import ThemePicker from "@/components/ThemePicker.vue";
import {
  BookOpen,
  ChefHat,
  ShoppingBasket,
  ShoppingCart,
  UserRound,
} from "@lucide/vue";
import { useSystemBars } from "@/pwa/systemBars";
import { ref, watch } from "vue";
import Tabs from "primevue/tabs";
import TabList from "primevue/tablist";
import Tab from "primevue/tab";
import TabPanel from "primevue/tabpanel";
import { backToCookbook } from "@/features/recipes/useRecipePage";
import { current, dialog, tab } from "@/stores/cookbook";

defineProps<{ accountLabel: string }>();
defineEmits<{ account: [] }>();
const pages = [
  ["Recettes", BookOpen],
  ["Paniers", ShoppingBasket],
  ["Courses", ShoppingCart],
] as const;

const header = ref<HTMLElement>();
useSystemBars(header, current);
const track = ref<HTMLElement>();
const preview = ref("");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const swipeThreshold = 60;
let start: Touch | undefined;
let animation: Animation | undefined;
let offset = 0;

function resetSwipe() {
  start = undefined;
  animation?.cancel();
  animation = undefined;
  offset = 0;
  preview.value = "";
  track.value?.style.removeProperty("transform");
}
watch([tab, dialog, current], resetSwipe, { flush: "sync" });

function navigate(destination: string) {
  tab.value = destination;
  if (current.value) backToCookbook();
}

function startSwipe(event: TouchEvent) {
  if (event.touches.length !== 1) return resetSwipe();
  if (
    current.value ||
    !window.matchMedia("(max-width: 760px)").matches ||
    dialog.value
  )
    return;
  if (
    event.target instanceof Element &&
    event.target.closest(
      ".filters, .drag-handle, input, textarea, select, [role=combobox], [contenteditable]",
    )
  )
    return;
  start = event.touches[0];
}

function adjacent(dx: number) {
  const index = pages.findIndex(([title]) => title === tab.value);
  return dx ? pages[index - Math.sign(dx)]?.[0] : undefined;
}

function position(el: HTMLElement, x: number, top: number) {
  preview.value = adjacent(x) ?? "";
  el.style.setProperty("--side", x < 0 ? "100%" : "-100%");
  el.style.setProperty("--offset", top + "px");
  el.style.transform = "translateX(" + x + "px)";
}

function moveSwipe(event: TouchEvent) {
  const point = event.touches[0];
  const el = track.value;
  if (!start || !el || point.identifier !== start.identifier) return;
  const dx = point.clientX - start.clientX;
  const dy = point.clientY - start.clientY;
  if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 10) {
    start = undefined;
    if (!animation) resetSwipe();
    return;
  }
  if (reducedMotion.matches || (Math.abs(dx) < 8 && !offset)) return;
  // Continue from the visible position instead of dropping a second swipe.
  if (animation) {
    offset = new DOMMatrixReadOnly(getComputedStyle(el).transform).m41;
    animation.cancel();
    animation = undefined;
  }
  // Blend out the remaining distance before crossing the next page boundary.
  const x = dx + offset * Math.max(0, 1 - Math.abs(dx) / swipeThreshold);
  position(
    el,
    adjacent(x) ? x : 0,
    Math.max(0, -el.getBoundingClientRect().top),
  );
}

function endSwipe(event: TouchEvent) {
  const origin = start;
  start = undefined;
  const end = event.changedTouches[0];
  const el = track.value;
  if (!origin || !end || !el || end.identifier !== origin.identifier) return;
  const dx = end.clientX - origin.clientX;
  const dy = end.clientY - origin.clientY;
  const next =
    Math.abs(dx) >= Math.max(swipeThreshold, Math.abs(dy) * 1.5)
      ? adjacent(dx)
      : undefined;
  if (next) {
    // Select the destination now and keep the outgoing panel in place visually.
    const from = el.getBoundingClientRect();
    const x = from.x - Math.sign(dx) * from.width;
    const scroll = window.scrollY;
    tab.value = next;
    window.scrollTo(0, 0);
    position(el, x, -scroll);
  }
  offset = 0;
  if (animation) return;
  if (!preview.value || reducedMotion.matches) return resetSwipe();
  const transition = el.animate(
    [{ transform: el.style.transform }, { transform: "translateX(0)" }],
    { duration: 220, easing: "cubic-bezier(.22,.75,.3,1)", fill: "forwards" },
  );
  animation = transition;
  transition.onfinish = () => {
    if (animation !== transition) return;
    transition.cancel();
    animation = undefined;
    preview.value = "";
    el.style.removeProperty("transform");
  };
}
</script>
<template>
  <Tabs
    v-model:value="tab"
    class="pages"
    @touchstart.passive="startSwipe"
    @touchmove.passive="moveSwipe"
    @touchend.passive="endSwipe"
    @touchcancel="resetSwipe"
  >
    <header ref="header" :class="{ 'detail-header': current }">
      <div class="bar">
        <PButton unstyled class="logo" @click="navigate('Recettes')">
          <span><ChefHat /></span>Meal Buddy
        </PButton>
        <TabList
          class="page-nav"
          :pt="{ content: { 'aria-label': 'Navigation principale' } }"
        >
          <Tab
            v-for="[title, icon] in pages"
            :key="title"
            :value="title"
            @click="navigate(title)"
          >
            <component :is="icon" />{{ title }}
          </Tab>
        </TabList>
        <div class="header-actions">
          <ThemePicker />
          <PButton
            unstyled
            class="account"
            :aria-label="accountLabel"
            @click="$emit('account')"
          >
            <UserRound /><span>{{ accountLabel }}</span>
          </PButton>
        </div>
      </div>
    </header>
    <slot name="detail" />
    <main v-show="!current" class="page-viewport">
      <div ref="track" class="page-track">
        <TabPanel
          v-for="[title] in pages"
          :key="title"
          :value="title"
          :class="{ 'page-preview': title === preview }"
          :inert="title !== tab"
          :aria-hidden="title !== tab"
        >
          <div v-if="title === tab || title === preview" class="page-container">
            <slot v-if="title === 'Recettes'" />
            <slot v-else name="planner" :page="title" />
          </div>
        </TabPanel>
      </div>
    </main>
  </Tabs>
</template>

<style scoped>
@media (max-width: 760px) {
  .detail-header {
    display: none;
  }
}
.page-viewport {
  overflow: clip;
  flex: 1;
}
.page-track {
  position: relative;
}
.page-track :deep(.page-preview) {
  /* PrimeVue hides inactive panels inline. Only the adjacent preview is visible. */
  display: block !important;
  position: absolute;
  left: var(--side);
  top: var(--offset);
  width: 100%;
}
</style>

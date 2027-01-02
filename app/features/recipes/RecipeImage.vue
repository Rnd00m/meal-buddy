<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted } from "vue";
import { ImageOff } from "@lucide/vue";
import { offline } from "@/pwa/pwa";
import { downloadPhoto, isStored } from "@/services/photos";
const props = defineProps<{ image: string | Blob }>();
const src = ref("");
const element = ref<HTMLImageElement>();
const visible = ref(false);
let observer: IntersectionObserver | undefined;
onMounted(() => {
  if (
    !element.value ||
    typeof props.image !== "string" ||
    !isStored(props.image) ||
    !("IntersectionObserver" in window)
  ) {
    visible.value = true;
    return;
  }
  observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        visible.value = true;
        observer?.disconnect();
      }
    },
    { rootMargin: "240px" },
  );
  observer.observe(element.value);
});
onUnmounted(() => observer?.disconnect());
// Keep loaded object URLs alive during an outage. Only retry missing photos.
const retry = ref(0);
watch(offline, (lost) => {
  if (!lost && !src.value) retry.value++;
});
watch(
  [() => props.image, visible, retry],
  async ([image, ready], _, cleanup) => {
    src.value = "";
    if (image instanceof Blob) {
      const url = URL.createObjectURL(image);
      src.value = url;
      cleanup(() => URL.revokeObjectURL(url));
      return;
    }
    if (!isStored(image)) {
      if (image.startsWith("https://") || image.startsWith("blob:"))
        src.value = image;
      return;
    }
    if (!ready || offline.value) return;
    let active = true,
      objectUrl = "";
    cleanup(() => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    });
    try {
      const data = await downloadPhoto(image);
      if (active) {
        objectUrl = URL.createObjectURL(data);
        src.value = objectUrl;
      }
    } catch {
      /* Keep the fallback icon when a private file is unavailable. */
    }
  },
  { immediate: true },
);
</script>
<template>
  <span
    v-if="offline && visible && !src"
    class="photo-placeholder"
    role="img"
    aria-label="Photo indisponible hors connexion"
  >
    <ImageOff aria-hidden="true" />
  </span>
  <img
    v-else
    ref="element"
    :style="{ visibility: src ? undefined : 'hidden' }"
    :src="src || undefined"
    alt=""
    referrerpolicy="no-referrer"
    loading="lazy"
    @error="src = ''"
  />
</template>
<style scoped>
.photo-placeholder {
  display: grid;
  place-items: center;
  background: light-dark(#eef0e4, #26352e);
  color: #8aa08e;
}
.photo-placeholder svg {
  width: min(52px, 60%);
  height: auto;
}
</style>

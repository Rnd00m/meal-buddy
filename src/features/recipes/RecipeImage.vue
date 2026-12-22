<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted } from "vue";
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
watch(
  [() => props.image, visible, offline],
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
  <img
    ref="element"
    :style="{ visibility: src ? undefined : 'hidden' }"
    :src="src || undefined"
    alt=""
    referrerpolicy="no-referrer"
    loading="lazy"
    @error="src = ''"
  />
</template>

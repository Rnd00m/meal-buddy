import { computed, ref, watch } from "vue";

export type Appearance = "light" | "dark" | "system";
const root = document.documentElement;
const saved = root.dataset.theme;
const media = window.matchMedia("(prefers-color-scheme: dark)");
const systemDark = ref(media.matches);
const choice = ref<Appearance>(
  saved === "dark" || saved === "light" ? saved : "system",
);
export const appearance = computed(() => choice.value);
export const dark = computed(() =>
  choice.value === "system" ? systemDark.value : choice.value === "dark",
);

media.addEventListener("change", (event) => (systemDark.value = event.matches));
watch(
  dark,
  (enabled) => {
    root.classList.toggle("dark", enabled);
    const meta = document.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"]',
    );
    if (meta) meta.content = enabled ? "#121a18" : "#faf9f5";
  },
  { immediate: true, flush: "sync" },
);

export function setAppearance(mode: Appearance) {
  root.dataset.theme = mode;
  choice.value = mode;
  try {
    localStorage.setItem("meal-buddy:theme", mode);
  } catch {
    // The preference still applies for this session.
  }
}

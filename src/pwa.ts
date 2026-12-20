import { ref, shallowRef } from "vue";

interface InstallPrompt extends Event {
  prompt(): Promise<{ outcome: "accepted" | "dismissed" }>;
}

export const offline = ref(!navigator.onLine);
export const installPrompt = shallowRef<InstallPrompt>();
const standalone = window.matchMedia("(display-mode: standalone)");
export const installed = ref(standalone.matches);
export const isProduction = import.meta.env.PROD;

window.addEventListener("offline", () => (offline.value = true));
window.addEventListener("online", () => (offline.value = false));
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPrompt.value = event as InstallPrompt;
});
window.addEventListener("appinstalled", () => {
  installed.value = true;
  installPrompt.value = undefined;
});

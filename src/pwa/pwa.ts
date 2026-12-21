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

// Keep the current form intact until the user chooses to activate the new build.
export const updateReady = shallowRef<ServiceWorker>();
if (isProduction && "serviceWorker" in navigator) {
  void navigator.serviceWorker.ready.then((registration) => {
    function observeUpdate() {
      const worker = registration.installing;
      if (!worker || !registration.active) return;
      worker.addEventListener("statechange", () => {
        if (worker.state === "installed") updateReady.value = worker;
      });
    }
    updateReady.value = registration.waiting ?? undefined;
    observeUpdate();
    registration.addEventListener("updatefound", observeUpdate);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && navigator.onLine && !registration.installing)
        void registration.update().catch(() => {});
    });
  });
}

export function applyUpdate() {
  const worker = updateReady.value;
  if (!worker) return;
  if (worker.state === "activated") return location.reload();
  worker.addEventListener("statechange", () => {
    if (worker.state === "activated") location.reload();
  });
  worker.postMessage({ type: "SKIP_WAITING" });
}

import { onUnmounted, ref, watch } from "vue";
import { useNotifications } from "@/composables/useNotifications";

const key = "meal-buddy:keep-screen-on";
export const supported = typeof navigator.wakeLock?.request === "function";
export const enabled = ref(false);
export const active = ref(false);

// One lock for the entire app, independent of the current page or dialog.
export function useScreenWakeLock() {
  const notify = useNotifications();
  if (!supported) return;
  try {
    enabled.value = localStorage.getItem(key) === "true";
  } catch {
    /* The preference still works for this session. */
  }
  watch(enabled, (value) => {
    try {
      localStorage.setItem(key, String(value));
    } catch {
      notify.warn("Ce réglage ne sera pas mémorisé sur cet appareil.");
    }
  });

  const visible = ref(document.visibilityState === "visible");
  const refresh = () => {
    visible.value = document.visibilityState === "visible";
  };
  const hide = () => {
    visible.value = false;
  };
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("pageshow", refresh);
  window.addEventListener("pagehide", hide);
  onUnmounted(() => {
    document.removeEventListener("visibilitychange", refresh);
    window.removeEventListener("pageshow", refresh);
    window.removeEventListener("pagehide", hide);
  });

  watch(
    [enabled, visible],
    async ([wanted, shown], _, cleanup) => {
      if (!wanted || !shown) return;
      let cancelled = false;
      let lock: WakeLockSentinel | undefined;
      function unavailable() {
        active.value = false;
        if (cancelled || document.visibilityState !== "visible") return;
        notify.warn(
          "L’appareil peut se mettre en veille. Vérifiez le mode économie d’énergie ou les autorisations du navigateur.",
        );
      }
      cleanup(() => {
        cancelled = true;
        active.value = false;
        if (lock) {
          lock.removeEventListener("release", unavailable);
          void lock.release().catch(() => {});
        }
      });
      try {
        lock = await navigator.wakeLock.request("screen");
        // The app may have been hidden or the setting switched off while waiting.
        if (cancelled) {
          await lock.release();
          return;
        }
        if (lock.released) return unavailable();
        active.value = true;
        lock.addEventListener("release", unavailable, { once: true });
      } catch {
        if (!cancelled) unavailable();
      }
    },
    { immediate: true },
  );
}

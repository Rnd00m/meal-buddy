import { onMounted, onUnmounted, watch, type Ref } from "vue";

// Standalone browsers that reserve the status bar use theme-color instead
// of rendering the underlying page. Update only at the header boundary.
export function useSystemBars(
  header: Ref<HTMLElement | undefined>,
  detail: Ref<unknown>,
) {
  let cleanup: (() => void) | undefined;
  onMounted(() => {
    const meta = document.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"]',
    );
    const bar = header.value;
    if (!meta || !bar || !matchMedia("(display-mode: standalone)").matches)
      return;
    const original = meta.content;
    const root = document.documentElement;
    root.classList.add("standalone");
    const update = () => {
      if (parseFloat(getComputedStyle(document.body).paddingTop) > 0) {
        meta.content = "transparent";
        return;
      }
      const top =
        detail.value || bar.getBoundingClientRect().bottom > 0 ? bar : root;
      const background = getComputedStyle(top).backgroundColor;
      const layers = document.querySelectorAll(".p-dialog-mask").length;
      // PrimeVue Aura's light mask is 40% black. Nested dialogs stack.
      const color = background.replace(/\d+/g, (channel) =>
        String(Math.round(Number(channel) * 0.6 ** layers)),
      );
      if (meta.content !== color) meta.content = color;
    };
    const observer = new IntersectionObserver(update);
    observer.observe(bar);
    const dialogs = new MutationObserver(update);
    dialogs.observe(document.body, { childList: true });
    window.addEventListener("resize", update);
    const stop = watch(detail, update, { flush: "post" });
    update();
    cleanup = () => {
      observer.disconnect();
      dialogs.disconnect();
      window.removeEventListener("resize", update);
      stop();
      root.classList.remove("standalone");
      meta.content = original;
    };
  });
  onUnmounted(() => cleanup?.());
}

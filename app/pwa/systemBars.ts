import { dark } from "@/styles/appearance";
import { onMounted, onUnmounted, watch, type Ref } from "vue";

// Composite the actual PrimeVue backdrop colors, including nested dialogs.
// Only sample frames for the duration of a mask animation.
function maskedColor(background: string, schedule: () => void) {
  const rgb = background
    .match(/[\d.]+/g)!
    .slice(0, 3)
    .map(Number);
  for (const mask of document.querySelectorAll(".p-dialog-mask")) {
    const color = getComputedStyle(mask).backgroundColor;
    const [r, g, b, alpha = 1] = color.match(/[\d.]+/g)!.map(Number);
    [r, g, b].forEach((value, i) => (rgb[i] += (value - rgb[i]) * alpha));
    if (
      mask
        .getAnimations()
        .some((animation) => animation.playState === "running")
    )
      schedule();
  }
  return "rgb(" + rgb.map(Math.round).join(", ") + ")";
}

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
    let frame = 0;
    let observer: IntersectionObserver | undefined;
    let topInset = -1;
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    const update = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      const style = getComputedStyle(document.body);
      const top = parseFloat(style.paddingTop);
      // The visible viewport starts below the status icons.
      if (top !== topInset) {
        topInset = top;
        observer?.disconnect();
        observer = new IntersectionObserver(schedule, {
          rootMargin: `-${top}px 0px 0px`,
          threshold: 0.001,
        });
        observer.observe(bar);
      }
      const showHeader =
        !!detail.value || bar.getBoundingClientRect().bottom > top;
      root.classList.toggle("header-visible", showHeader);
      const coversBottom = parseFloat(style.paddingBottom) > 0;
      // Android can reserve the navigation bar independently of the status bar.
      // With only one theme color available, match both edges to the page.
      root.classList.toggle("shared-bar-color", !coversBottom);
      // When Android exposes the gesture area, leave the canvas behind it
      // to the page, even if the status bar still needs a theme color.
      if (coversBottom) root.style.removeProperty("background-color");
      if (top > 0 && coversBottom) {
        if (meta.content !== "transparent") meta.content = "transparent";
        return;
      }
      const surface = showHeader && coversBottom ? bar : document.body;
      const color = maskedColor(
        getComputedStyle(surface).backgroundColor,
        schedule,
      );
      if (meta.content !== color) meta.content = color;
      if (!coversBottom && root.style.backgroundColor !== color)
        root.style.backgroundColor = color;
    };
    const animationStarted = (event: Event) => {
      if (
        event.target instanceof Element &&
        event.target.matches(".p-dialog-mask")
      )
        schedule();
    };
    document.addEventListener("animationstart", animationStarted);
    document.addEventListener("transitionrun", animationStarted);
    // Android can change safe-area padding without resizing the window.
    const insets = new ResizeObserver(schedule);
    insets.observe(document.body);
    const dialogs = new MutationObserver(schedule);
    dialogs.observe(document.body, { childList: true });
    window.addEventListener("resize", update);
    const stop = watch([detail, dark], update, { flush: "post" });
    update();
    cleanup = () => {
      observer?.disconnect();
      dialogs.disconnect();
      window.removeEventListener("resize", update);
      stop();
      document.removeEventListener("animationstart", animationStarted);
      document.removeEventListener("transitionrun", animationStarted);
      insets.disconnect();
      cancelAnimationFrame(frame);
      root.classList.remove("standalone", "shared-bar-color", "header-visible");
      root.style.removeProperty("background-color");
      meta.content = original;
    };
  });
  onUnmounted(() => cleanup?.());
}

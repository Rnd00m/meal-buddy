import type { Browser } from "playwright";
import assert from "node:assert/strict";

export async function testScreenWake(browser: Browser, origin: string) {
  const page = await browser.newPage({ viewport: { width: 320, height: 680 } });
  await page.route("https://images.unsplash.com/**", (route) => route.abort());
  page.setDefaultTimeout(6000);
  try {
    await page.addInitScript(() => {
      const stats = document.createElement("div");
      stats.id = "wake-stats";
      stats.hidden = true;
      let requests = 0;
      let releases = 0;
      document.addEventListener("DOMContentLoaded", () =>
        document.body.append(stats),
      );
      Object.defineProperty(navigator, "wakeLock", {
        configurable: true,
        value: {
          async request(type: string) {
            if (type !== "screen") throw new Error("Unexpected lock type");
            stats.dataset.requests = String(++requests);
            if (stats.dataset.deny)
              throw new DOMException("Denied", "NotAllowedError");
            const sentinel = new EventTarget();
            return Object.assign(sentinel, {
              async release() {
                stats.dataset.releases = String(++releases);
                sentinel.dispatchEvent(new Event("release"));
              },
            });
          },
        },
      });
    });
    const label = "Garder l’écran allumé";
    const toggle = page.getByRole("switch", { name: label });
    const shortcut = page.getByRole("button", { name: label });
    const stats = page.locator("#wake-stats");
    const count = (key: string, n: number) =>
      page
        .locator("#wake-stats[data-" + key + '="' + n + '"]')
        .waitFor({ state: "attached" });
    await page.goto(origin, { waitUntil: "domcontentloaded" });
    await page.locator("article .picture").first().click();
    assert.equal(await shortcut.getAttribute("aria-pressed"), "false");
    assert.equal(await stats.getAttribute("data-requests"), null);
    await shortcut.click();
    await count("requests", 1);
    await page.getByRole("button", { name: "Retour", exact: true }).click();
    await page.getByRole("button", { name: "Connexion", exact: true }).click();
    assert(await toggle.isChecked());
    const setting = page.locator(".wake-setting");
    await setting.scrollIntoViewIfNeeded();
    const title = (await setting.locator("label").boundingBox())!;
    const control = (await setting.locator(".p-toggleswitch").boundingBox())!;
    const hint = (await setting.locator("small").boundingBox())!;
    assert(control.width >= 40 && title.x + title.width <= control.x);
    assert(
      Math.abs(title.y + title.height / 2 - control.y - control.height / 2) < 1,
    );
    assert(
      hint.y >= control.y + control.height &&
        hint.x + hint.width >= control.x + control.width - 1,
    );
    assert(await setting.evaluate((el) => el.scrollWidth <= el.clientWidth));
    assert.equal(await stats.getAttribute("data-releases"), null);
    await page.reload({ waitUntil: "domcontentloaded" });
    await count("requests", 1);
    const visibility = (value: string) =>
      page.evaluate((state) => {
        Object.defineProperty(document, "visibilityState", {
          configurable: true,
          value: state,
        });
        document.dispatchEvent(new Event("visibilitychange"));
      }, value);
    await visibility("hidden");
    await count("releases", 1);
    await visibility("visible");
    await count("requests", 2);
    await page.getByRole("button", { name: "Connexion", exact: true }).click();
    await toggle.uncheck();
    await count("releases", 2);
    await stats.evaluate((el) => el.setAttribute("data-deny", "true"));
    await toggle.check();
    await page.getByText(/Vérifiez le mode économie/).waitFor();
    await toggle.uncheck();
    await page.addInitScript(() =>
      Object.defineProperty(navigator, "wakeLock", { value: undefined }),
    );
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Connexion", exact: true }).click();
    assert(await toggle.isDisabled());
  } finally {
    await page.close();
  }
}

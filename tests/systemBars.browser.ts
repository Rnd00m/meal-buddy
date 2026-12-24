import type { Browser } from "playwright";
import assert from "node:assert/strict";

export async function testSystemBars(browser: Browser, origin: string) {
  const page = await browser.newPage({ viewport: { width: 360, height: 720 } });
  page.setDefaultTimeout(5000);
  try {
    await page.addInitScript(() => {
      const match = window.matchMedia.bind(window);
      window.matchMedia = (query) =>
        match(query === "(display-mode: standalone)" ? "all" : query);
    });
    await page.goto(origin, { waitUntil: "domcontentloaded" });
    const color = (value: string) =>
      page
        .locator('meta[name="theme-color"][content="' + value + '"]')
        .waitFor({ state: "attached" });
    await page.locator("article").first().waitFor();
    await color("rgb(255, 255, 255)");
    assert.equal(
      await page
        .locator('meta[name="apple-mobile-web-app-status-bar-style"]')
        .getAttribute("content"),
      "black-translucent",
    );
    await page.evaluate(() => window.scrollTo(0, 350));
    await color("rgb(250, 249, 245)");
    await page.evaluate(() => window.scrollTo(0, 0));
    await color("rgb(255, 255, 255)");
    await page.getByRole("button", { name: "Connexion", exact: true }).click();
    await color("rgb(153, 153, 153)");
    await page.keyboard.press("Escape");
    await color("rgb(255, 255, 255)");
    const session = await page.context().newCDPSession(page);
    await session.send("Emulation.setSafeAreaInsetsOverride", {
      insets: { top: 40, bottom: 24 },
    });
    await page.setViewportSize({ width: 365, height: 720 });
    await color("transparent");
    assert.deepEqual(
      await page.evaluate(() =>
        ["::before", "::after"].map(
          (pseudo) => getComputedStyle(document.body, pseudo).content,
        ),
      ),
      ["none", "none"],
    );
    await page.evaluate(() => window.scrollTo(0, 350));
    assert.equal((await page.locator(".tools").boundingBox())!.y, 40);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByRole("button", { name: "Connexion", exact: true }).click();
    const dialog = await page.getByRole("dialog").boundingBox();
    assert.ok(dialog && dialog.y >= 40 && dialog.y + dialog.height <= 720 - 24);
  } finally {
    await page.close();
  }
}

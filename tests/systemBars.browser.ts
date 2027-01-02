import type { Browser, Page } from "playwright";
import sharp from "sharp";
import assert from "node:assert/strict";

export async function checkGestureArea(page: Page) {
  // A scrolling element must remain visible behind the gesture area.
  await page.evaluate(() => {
    const probe = document.createElement("div");
    probe.id = "edge-probe";
    probe.style.cssText =
      "position:absolute;left:2px;width:8px;height:8px;background:#d85020;top:" +
      (scrollY + innerHeight - 8) +
      "px";
    document.body.append(probe);
  });
  const pixel = await sharp(await page.screenshot())
    .extract({
      left: 5,
      top: page.viewportSize()!.height - 2,
      width: 1,
      height: 1,
    })
    .removeAlpha()
    .raw()
    .toBuffer();
  assert.deepEqual([...pixel], [216, 80, 32]);
  await page.locator("#edge-probe").evaluate((el) => el.remove());
}

export async function testSystemBars(browser: Browser, origin: string) {
  const page = await browser.newPage({ viewport: { width: 360, height: 720 } });
  await page.route("https://images.unsplash.com/**", (route) => route.abort());
  page.setDefaultTimeout(8500);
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
    await color("rgb(250, 249, 245)");
    assert.equal(
      await page
        .locator('meta[name="apple-mobile-web-app-status-bar-style"]')
        .getAttribute("content"),
      "black-translucent",
    );
    assert.match(
      (await page.locator('meta[name="viewport"]').getAttribute("content")) ??
        "",
      /viewport-fit=cover/,
    );
    const picker = page.getByRole("button", { name: /^Thème ·/ });
    const choose = async (name: string) => {
      await picker.click();
      await page.getByRole("menuitemradio", { name, exact: true }).click();
      await page.getByRole("menu").waitFor({ state: "hidden" });
    };
    const surface = () =>
      page
        .locator("article")
        .first()
        .evaluate((el) => getComputedStyle(el).backgroundColor);
    await page.emulateMedia({ colorScheme: "dark" });
    await color("rgb(18, 26, 24)");
    assert.equal(await surface(), "rgb(28, 41, 37)");
    await choose("Clair");
    await color("rgb(250, 249, 245)");
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Thème · Clair" }).waitFor();
    assert.equal(await surface(), "rgb(255, 255, 255)");
    await page.setViewportSize({ width: 320, height: 680 });
    await page.locator("article .picture").first().click();
    await page.locator(".recipe-page").waitFor();
    assert.equal(await picker.count(), 1);
    await choose("Sombre");
    await page.emulateMedia({ colorScheme: "light" });
    await color("rgb(18, 26, 24)");
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      320,
    );
    await choose("Système");
    await color("rgb(250, 249, 245)");
    await page.setViewportSize({ width: 1120, height: 900 });
    assert.equal(await picker.count(), 1);
    await page.getByRole("button", { name: "Retour", exact: true }).click();
    await page.locator(".recipe-page").waitFor({ state: "hidden" });
    await page.setViewportSize({ width: 360, height: 720 });
    const session = await page.context().newCDPSession(page);
    const insets = async (top: number, bottom: number) => {
      await session.send("Emulation.setSafeAreaInsetsOverride", {
        insets: { top, bottom },
      });
      await page.evaluate(() => window.dispatchEvent(new Event("resize")));
    };
    await insets(0, 24);
    await color("rgb(255, 255, 255)");
    assert.equal(
      await page.evaluate(
        () => getComputedStyle(document.documentElement).backgroundColor,
      ),
      "rgb(250, 249, 245)",
      "The white status bar must not recolor the gesture area",
    );
    await page.evaluate(() => window.scrollTo(0, 350));
    await color("rgb(250, 249, 245)");
    await checkGestureArea(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await color("rgb(255, 255, 255)");
    await insets(40, 0);
    await color("rgb(250, 249, 245)");
    const transitions = await page.evaluateHandle(() => {
      const values: { theme: string; canvas: string }[] = [];
      const meta = document.querySelector<HTMLMetaElement>(
        'meta[name="theme-color"]',
      )!;
      new MutationObserver(() =>
        values.push({
          theme: meta.content,
          canvas: getComputedStyle(document.documentElement).backgroundColor,
        }),
      ).observe(meta, {
        attributes: true,
      });
      return values;
    });
    await page.getByRole("button", { name: "Connexion", exact: true }).click();
    await color("rgb(150, 149, 147)");
    const edge = await sharp(await page.screenshot())
      .extract({ left: 0, top: 719, width: 1, height: 1 })
      .removeAlpha()
      .raw()
      .toBuffer();
    assert.deepEqual([...edge], [150, 149, 147]);
    await page.keyboard.press("Escape");
    await color("rgb(250, 249, 245)");
    const steps = await transitions.jsonValue();
    for (const { theme, canvas } of steps) assert.equal(theme, canvas);
    const frames = steps.map((s) => s.theme);
    const darkest = frames.indexOf("rgb(150, 149, 147)");
    assert.ok(
      darkest > 0 && darkest < frames.length - 2,
      "Intermediate colors on both opening and closing",
    );
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    await insets(40, 24);
    await color("transparent");
    const checkStatusBar = async (expected: number[]) => {
      await page.waitForFunction(
        (rgb) =>
          getComputedStyle(document.body, "::before").backgroundColor === rgb,
        `rgb(${expected.join(", ")})`,
      );
      const pixel = await sharp(await page.screenshot())
        .extract({ left: 90, top: 20, width: 1, height: 1 })
        .removeAlpha()
        .raw()
        .toBuffer();
      assert.deepEqual([...pixel], expected);
    };
    await checkStatusBar([255, 255, 255]);
    await page.emulateMedia({ colorScheme: "dark" });
    await checkStatusBar([28, 41, 37]);
    await page.evaluate(() => window.scrollTo(0, 350));
    await checkStatusBar([18, 26, 24]);
    await page.emulateMedia({ colorScheme: "light" });
    await checkStatusBar([250, 249, 245]);
    assert.equal((await page.locator(".tools").boundingBox())!.y, 40);
    await checkGestureArea(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await checkStatusBar([255, 255, 255]);
    await page.getByRole("button", { name: "Connexion", exact: true }).click();
    const dialog = await page.getByRole("dialog").boundingBox();
    assert.ok(dialog && dialog.y >= 40 && dialog.y + dialog.height <= 720 - 24);
    assert.equal(
      await page.getByRole("button", { name: /plein écran/i }).count(),
      0,
    );
  } finally {
    await page.close();
  }
}

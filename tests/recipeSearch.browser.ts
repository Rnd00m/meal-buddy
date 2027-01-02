import assert from "node:assert/strict";
import type { Browser } from "playwright";
import { examples } from "../server/seed.ts";

export async function testRecipeSearch(browser: Browser, origin: string) {
  const page = await browser.newPage({ viewport: { width: 375, height: 720 } });
  await page.route("https://images.unsplash.com/**", (route) => route.abort());
  page.setDefaultTimeout(8500);
  try {
    const recipes = Array.from({ length: 55 }, (_, i) => ({
      ...examples[0],
      id: String(i),
      title: "Recette " + i,
      image: "",
      category: i >= 53 ? "Dessert" : "Plat",
      ingredients: [{ qty: 1, unit: "", name: i === 54 ? "pêche" : "riz" }],
    }));
    const request = page.waitForRequest("**/api/v1/examples");
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/v1/examples", async (route) => {
      await pending;
      await route.fulfill({ json: recipes });
    });
    await page.goto(origin);
    await request;
    const startup = page.locator("#startup");
    assert(await startup.isVisible());
    assert(await page.getByRole("searchbox").isHidden());
    release();
    const cards = page.locator("article");
    await cards.first().waitFor();
    assert(await startup.isHidden());

    assert.equal(await cards.count(), 24);
    const search = page.getByRole("searchbox");
    await page.getByRole("button", { name: "Desserts", exact: true }).click();
    assert.equal(await cards.count(), 2);
    await page.getByText("2 recettes sur 55", { exact: true }).waitFor();
    await search.fill("peche");
    await page.getByText("1 recette sur 55", { exact: true }).waitFor();
    await search.fill("pêches");
    await page.getByText("1 recette sur 55", { exact: true }).waitFor();
    assert.deepEqual(await cards.locator(".title").allTextContents(), [
      "Recette 54",
    ]);
    await search.fill("introuvable");
    await page.getByText("0 recette sur 55", { exact: true }).waitFor();
    await search.clear();
    await page.getByRole("button", { name: "Toutes", exact: true }).click();
    for (const count of [48, 55]) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await cards.nth(count - 1).waitFor();
      assert.equal(await cards.count(), count);
    }
    await cards.last().locator(".title").click();
    await page.locator(".recipe-page").waitFor();
    await page.keyboard.press("Escape");
    await page.locator(".recipe-page").waitFor({ state: "hidden" });
    assert.equal(await cards.count(), 55);
    await search.fill("Recette 54");
    assert.equal(await cards.count(), 1);
    await search.clear();
    assert.equal(await cards.count(), 24);
  } finally {
    await page.close();
  }
}

import assert from "node:assert/strict";
import { randomUUIDv7 } from "node:crypto";
import type { Browser } from "playwright";
import { examples } from "../server/seed.ts";

// A locally available cookbook is not a session. No auth provider state is
// present in this browser context, even when the network returns.
export async function testOfflineIdentity(browser: Browser, origin: string) {
  const page = await browser.newPage();
  await page.route("https://images.unsplash.com/**", (route) => route.abort());
  page.setDefaultTimeout(8000);
  try {
    await page.goto(origin);
    await page.locator("#startup").waitFor({ state: "hidden" });
    await page.waitForFunction(
      () => navigator.serviceWorker.controller !== null,
      undefined,
      { timeout: 15000 },
    );
    const owner = randomUUIDv7();
    const space = randomUUIDv7();
    const fixture = {
      owner,
      space,
      name: "Camille",
      baskets: [],
      recipes: [
        {
          ...examples[0],
          id: randomUUIDv7(),
          title: "Carnet du voyage",
          isFavorite: true,
          image: "",
        },
      ],
    };
    await page.evaluate(async (data) => {
      localStorage.clear();
      await new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("keyval-store");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction("keyval", "readwrite");
          const key = "meal-buddy:cookbook:v2",
            slot = [key, "local", data.owner, data.space].join(":");
          tx.objectStore("keyval").put(data, slot);
          tx.objectStore("keyval").put(slot, key);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onabort = () => reject(tx.error);
        };
      });
    }, fixture);
    const requests: string[] = [];
    page.on("request", (req) => {
      if (
        req.url().includes("/api/v1/") &&
        !req.url().endsWith("/api/v1/examples")
      )
        requests.push(req.url());
    });
    await page.context().setOffline(true);
    await page.reload({ waitUntil: "domcontentloaded" });
    const card = page.getByText("Carnet du voyage", { exact: true });
    await card.waitFor();
    await page.getByRole("button", { name: "Favoris", exact: true }).click();
    assert(await card.isVisible());
    await page.context().setOffline(false);
    await page.waitForFunction(() => navigator.onLine);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await card.waitFor({ state: "hidden" });
    await page
      .getByRole("heading", { name: "Les recettes", exact: true })
      .waitFor();
    assert.deepEqual(requests, []);
    // A confirmed absence of session clears the cache for the next launch.
    await page.context().setOffline(true);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator("#startup").waitFor({ state: "hidden" });
    assert.equal(await card.count(), 0);
  } finally {
    await page.context().close();
  }
}

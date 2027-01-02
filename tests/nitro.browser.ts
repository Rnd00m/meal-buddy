import { testRecipeSearch } from "./recipeSearch.browser.ts";
import { testScreenWake } from "./screenWake.browser.ts";
import { testSystemBars } from "./systemBars.browser.ts";
import { testOfflineIdentity } from "./offlineIdentity.browser.ts";
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
const origin = "http://127.0.0.1:5184";
const dev = process.argv.includes("--dev");
const app = spawn(
  process.execPath,
  dev
    ? [
        "node_modules/nuxt/bin/nuxt.mjs",
        "dev",
        "--host",
        "127.0.0.1",
        "--port",
        "5184",
        "--no-fork",
      ]
    : [".output/server/index.mjs"],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      NUXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:5191",
      NUXT_PUBLIC_SUPABASE_KEY: "local",
      DATABASE_URL:
        "postgresql://postgres:[YOUR-DATABASE-PASSWORD]@localhost/postgres",
      PORT: "5184",
      HOST: "127.0.0.1",
      NODE_ENV: dev ? "development" : "production",
    },
  },
);
try {
  for (let i = 0; i < 80; i++) {
    if (
      await fetch(origin + "/api/v1/health")
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await wait(400);
  }
  assert.deepEqual(await (await fetch(origin + "/api/v1/health")).json(), {
    ok: true,
  });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.route("https://images.unsplash.com/**", (route) =>
      route.abort(),
    );
    page.on("pageerror", (e) => console.error(e.message));
    for (const path of [
      "",
      "openapi.json",
      "swagger-ui-bundle.js",
      "swagger-ui.css",
    ]) {
      const r = await fetch(origin + "/api/docs/" + path);
      assert.equal(r.status, dev ? 200 : 404, path);
      await r.body?.cancel();
    }
    if (dev) {
      await page.goto(origin + "/api/docs/");
      await page.locator(".opblock").first().waitFor({ timeout: 8000 });
      assert.ok((await page.locator(".opblock").count()) >= 53);
    }
    await page.goto(origin);
    await page.locator("article").first().waitFor({ timeout: 15000 });
    console.info(
      "Nuxt",
      dev ? "dev" : "production",
      await page.locator("article").count(),
    );
    if (dev) {
      // Restore a test session with the template database URL still in place.
      await page.evaluate(() => {
        localStorage.setItem(
          "sb-127-auth-token",
          JSON.stringify({
            access_token: "fixture",
            refresh_token: "fixture",
            token_type: "bearer",
            expires_at: Math.floor(Date.now() / 1000) + 3600,
            user: { id: crypto.randomUUID(), email: "test@example.org" },
          }),
        );
      });
      const requests: string[] = [];
      page.on("request", (r) => {
        if (new URL(r.url()).pathname === "/api/v1/sync")
          requests.push(r.method());
      });
      for (let i = 0; i < 2; i++) {
        await page.reload();
        await page
          .getByText(/Complétez DATABASE_URL/)
          .waitFor({ timeout: 8000 });
      }
      assert.deepEqual(requests, []);
    } else {
      await testRecipeSearch(browser, origin);
      await testScreenWake(browser, origin);
      await testSystemBars(browser, origin);
      await testOfflineIdentity(browser, origin);
      await page.waitForFunction(
        () => navigator.serviceWorker.controller !== null,
        undefined,
        { timeout: 15000 },
      );
      await page.context().setOffline(true);
      await page.reload();
      await page.locator("#app").waitFor({ timeout: 7000 });
    }
  } finally {
    await browser.close();
  }
} finally {
  app.kill();
}

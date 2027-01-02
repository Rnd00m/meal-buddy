// Run after tests/pg-fixture.ts on a disposable local PostgreSQL cluster.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { Client } from "pg";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { v7 } from "uuid";
import { openApi } from "../server/openapi.ts";
const connectionString = "postgres://tester@127.0.0.1:5489/meal_buddy_test";
const db = new Client({ connectionString });
await db.connect();
const user = await db.query(
  "select id,email,email_confirmed_at from auth.users where email='test@example.org' and (select shobj_description(oid,'pg_database') from pg_database where datname=current_database())='meal-buddy:disposable'",
);
await db.end();
assert.equal(user.rowCount, 1);
const auth = createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "http://127.0.0.1:5192");
  res.setHeader("Access-Control-Allow-Headers", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  if (req.method === "OPTIONS") {
    res.writeHead(204).end();
    return;
  }
  if (req.url?.startsWith("/auth/v1/token?") && req.method === "POST") {
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        access_token: "fixture",
        refresh_token: "fixture",
        token_type: "bearer",
        expires_in: 3600,
        user: user.rows[0],
      }),
    );
    return;
  }
  if (
    req.url !== "/auth/v1/user" ||
    req.headers.authorization !== "Bearer fixture"
  ) {
    res.writeHead(401).end();
    return;
  }
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(user.rows[0]));
});
auth.listen(5191, "127.0.0.1");
await once(auth, "listening");
const app = spawn(process.execPath, [".output/server/index.mjs"], {
  stdio: "inherit",
  env: {
    HOST: "127.0.0.1",
    PORT: "5192",
    NUXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:5191",
    NUXT_PUBLIC_SUPABASE_KEY: "local",
    DATABASE_URL: connectionString,
  },
});
const base = "http://127.0.0.1:5192";
const api = base + "/api/v1";
try {
  for (let i = 0; i < 60; i++) {
    if (
      await fetch(api + "/health")
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await wait(250);
  }
  // Exercise the compiled Nitro table as well as comparing filenames with OpenAPI.
  for (const [path, methods] of Object.entries(openApi().paths)) {
    for (const [method, operation] of Object.entries(methods)) {
      if (!(operation as { security: unknown[] }).security.length) continue;
      const url = api + path.replace(/\{\w+\}/g, () => v7());
      const response = await fetch(url, { method: method.toUpperCase() });
      assert.equal(response.status, 401, method + " " + path);
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      await response.body?.cancel();
    }
  }
  const headers = {
    authorization: "Bearer fixture",
    "content-type": "application/json",
  };
  const sync = await fetch(api + "/sync", { headers });
  assert.equal(sync.status, 200);
  const { space, changes } = await sync.json();
  const recipe = changes.find((c: { kind: string }) => c.kind === "recipes");
  assert.ok(recipe);
  const path = api + "/recipes/" + recipe.id;
  const options = {
    method: "POST",
    headers: { ...headers, "X-Cookbook": space, "Idempotency-Key": v7() },
    body: "{}",
  };
  const concurrent = await Promise.all([
    fetch(path + "/favorite/toggle", options),
    fetch(path + "/favorite/toggle", options),
  ]);
  for (const response of concurrent) assert.equal(response.status, 200);
  assert.deepEqual(await concurrent[0].json(), await concurrent[1].json());
  const saved = await (await fetch(path, { headers })).json();
  assert.equal(saved.isFavorite, !recipe.body.isFavorite);
  assert.ok(!("fans" in saved));
  const bookHeaders = { ...headers, "X-Cookbook": space };
  const get = async (path: string) => {
    const response = await fetch(api + path, { headers });
    assert.equal(response.status, 200, path);
    return response.json();
  };
  const [admin] = await get("/admin/users");
  assert.equal(admin.role, "admin");
  assert.equal((await get("/me")).role, admin.role);
  const adminPath = "/admin/users/" + admin.id;
  const adminPut = (endpoint: string, value: unknown) =>
    fetch(api + adminPath + endpoint, {
      method: "PUT",
      headers,
      body: JSON.stringify(value),
    });
  assert.equal((await adminPut("/role", { role: "user" })).status, 409);
  assert.equal(
    (await adminPut("/permissions/admin", { enabled: true })).status,
    422,
  );
  assert.equal(
    (await adminPut("/permissions/invite_users", { enabled: true })).status,
    200,
  );
  assert.deepEqual((await get("/me")).permissions, ["invite_users"]);
  assert.equal(
    (await adminPut("/permissions/invite_users", { enabled: false })).status,
    200,
  );
  assert.deepEqual(admin.permissions, []);
  assert.equal(saved.createdBy, admin.id);
  const initialCount = (await get("/recipes")).length;
  assert.ok(initialCount >= 1);
  const ingredient = (await get("/ingredients")).find(
    (item: { recipeIds: string[] }) => item.recipeIds.includes(recipe.id),
  );
  const matches = await get(
    "/ingredients/" + encodeURIComponent(ingredient.name) + "/recipes",
  );
  assert.ok(matches.some((item: { id: string }) => item.id === recipe.id));
  assert.equal(
    (await fetch(path, { method: "PATCH", headers: bookHeaders, body: "{}" }))
      .status,
    422,
  );
  assert.equal(
    (
      await fetch(path + "/favorite/toggle", {
        method: "POST",
        headers: { ...bookHeaders, "X-Cookbook": v7() },
        body: "{}",
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await fetch(path + "/favorite/toggle", {
        method: "POST",
        headers: { ...bookHeaders, "Idempotency-Key": "bad" },
        body: "{}",
      })
    ).status,
    422,
  );
  const write = async (path: string, method: string, body: unknown) => {
    const response = await fetch(api + path, {
      method,
      headers: bookHeaders,
      body: JSON.stringify(body),
    });
    assert.equal(response.status, 200, method + " " + path);
    return response.json();
  };
  // Verify a complete recipe lifecycle through the compiled, authenticated routes.
  const draft = {
    ...saved,
    title: "Recette de test",
    createdBy: v7(),
    sourceType: "url",
    sourceUrl: "https://jow.fr/recipes/tarte?from=fav",
    descriptionHtml: "<strong>Test</strong><script>bad()</script>",
  };
  const createOptions = {
    method: "POST",
    headers: { ...bookHeaders, "Idempotency-Key": v7() },
    body: JSON.stringify({ recipe: draft }),
  };
  const created = await fetch(api + "/recipes", createOptions);
  assert.equal(created.status, 200);
  const createdResult = await created.json();
  const createdPath = "/recipes/" + createdResult.id;
  const imported = await get(createdPath);
  assert.equal(imported.sourceUrl, "https://jow.fr/recipes/tarte");
  assert.equal(imported.createdBy, admin.id);
  const duplicate = await fetch(api + "/recipes", {
    ...createOptions,
    headers: bookHeaders,
  });
  assert.equal(duplicate.status, 409);
  const replay = await fetch(api + "/recipes", createOptions);
  assert.deepEqual(await replay.json(), createdResult);
  const conflict = await fetch(api + "/recipes", {
    ...createOptions,
    body: JSON.stringify({ recipe: { ...draft, title: "Conflit" } }),
  });
  assert.equal(conflict.status, 409);
  assert.equal((await get("/recipes")).length, initialCount + 1);
  assert.equal(
    (await get(createdPath)).descriptionHtml,
    "<strong>Test</strong>",
  );
  const tag = await write("/tags", "POST", {
    name: "Rapide",
    color: "#123456",
  });
  await write("/tags/" + tag.id, "PATCH", { name: "Test", color: "#123456" });
  await write("/tags/order", "PUT", { ids: [tag.id] });
  await write(createdPath + "/tags", "PATCH", { added: [tag.id], removed: [] });
  assert.deepEqual((await get(createdPath)).tagIds, [tag.id]);
  await write("/tags/" + tag.id, "DELETE", {});
  assert.deepEqual((await get(createdPath)).tagIds, []);
  await write(createdPath, "PATCH", {
    id: recipe.id,
    recipe: { ...draft, title: "Nouvelle version" },
  });
  assert.equal((await get(createdPath)).title, "Nouvelle version");
  assert.equal((await get("/recipes/" + recipe.id)).title, saved.title);
  const { basketId } = await write("/baskets", "POST", { title: "Courses" });
  const basket = "/baskets/" + basketId;
  await write(basket + "/shopping-items", "POST", {
    name: "Chocolat",
    basket: v7(),
  });
  await write(basket + "/shopping-items", "PATCH", {
    original: "Chocolat",
    name: "Chocolat noir",
  });
  assert.deepEqual((await get(basket)).manualItems, ["Chocolat noir"]);
  assert.equal((await get(basket + "/shopping-list")).length, 1);
  assert.equal((await get("/shopping/suggestions"))[0], "Chocolat noir");
  await write(basket + "/shopping-items", "DELETE", { name: "Chocolat noir" });
  await write(basket + "/meals", "POST", {
    recipeId: createdResult.id,
    count: 2,
  });
  const [meal] = (await get(basket)).meals;
  await write(basket + "/meals/" + meal.id, "PATCH", {
    recipeId: createdResult.id,
    count: 4,
  });
  assert.equal((await get(basket)).meals[0].count, 4);
  await write(createdPath, "DELETE", {});
  assert.equal((await get(basket)).meals.length, 0);
  assert.equal((await fetch(api + createdPath, { headers })).status, 404);
  await write(basket, "DELETE", {});
  if (process.argv.includes("--browser")) {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      page.setDefaultTimeout(10000);
      await page.route("**/*", (route) => {
        const url = new URL(route.request().url());
        return url.hostname === "127.0.0.1" ? route.continue() : route.abort();
      });
      await page.goto(base);
      await page.waitForFunction(
        () => navigator.serviceWorker.controller !== null,
        undefined,
        { timeout: 15000 },
      );
      await page
        .getByRole("button", { name: "Connexion", exact: true })
        .first()
        .click();
      await page.locator("input[type=email]").fill("test@example.org");
      await page.locator("input[type=password]").fill("local-fixture");
      const response = page.waitForResponse((r) =>
        r.url().includes("/api/v1/sync"),
      );
      await page
        .getByRole("button", { name: "Se connecter", exact: true })
        .click();
      assert.equal((await response).status(), 200);
      await page.waitForFunction(
        (count) => document.querySelectorAll("article").length === count,
        initialCount,
      );
      await page
        .getByRole("button", { name: admin.name, exact: true })
        .first()
        .click();
      await page.getByText("Rôles et permissions", { exact: true }).click();
      await page.getByText("Administrateur", { exact: true }).waitFor();
      await page.keyboard.press("Escape");
      await page.context().setOffline(true);
      await page.reload();
      await page.getByText(saved.title, { exact: true }).first().waitFor();
      const online = page.waitForResponse((r) =>
        r.url().includes("/api/v1/sync"),
      );
      await page.context().setOffline(false);
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      assert.equal((await online).status(), 200);
      console.info("Session synthétique • reconnexion Nuxt validée");
    } finally {
      await browser.close();
    }
  }
  const { token } = await (await fetch(path + "/share", options)).json();
  assert.ok(token);
  const preview = base + "/share/" + token;
  const html = await (await fetch(preview)).text();
  assert.match(html, /og:title/);
  assert.ok(!html.includes(space) && !html.includes(user.rows[0].email));
  assert.equal(
    (await fetch(path + "/share", { ...options, method: "DELETE" })).status,
    200,
  );
  assert.equal((await fetch(preview)).status, 404);
  console.info(
    "PostgreSQL + Nitro : contrôle d’accès, favori, partage SSR et révocation validés.",
  );
} finally {
  app.kill();
  auth.close();
}

import { test } from "node:test";
import { once } from "node:events";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { examples } from "../server/seed.ts";
import { shopping, type State } from "../shared/model.ts";

function client() {
  let cookie = "";
  return async <T = unknown>(
    action: string,
    body: unknown = {},
    status = 200,
  ): Promise<T> => {
    const res = await fetch("http://127.0.0.1:5198/api/" + action, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    assert.equal(res.status, status, action);
    cookie = res.headers.get("set-cookie")?.split(";")[0] ?? cookie;
    return (await res.json()) as T;
  };
}
test("Invitation, séparation des comptes, courses et favoris communs", async (t) => {
  const server = spawn(
    process.execPath,
    ["--import", "tsx", "server/index.ts"],
    {
      env: {
        ...process.env,
        PORT: "5198",
        DB_FILE: ":memory:",
        NODE_ENV: "production",
      },
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  t.after(() => {
    server.kill();
  });
  await once(server.stdout, "data");
  const a = client(),
    b = client();
  const email = "b@example.org",
    password = "Test-Famille-2026!";
  for (const weak of [
    "Court1!",
    "sans-majuscule-1",
    "SANS-MINUSCULE-1",
    "Pas-de-chiffre",
    "Pas de symbole 42",
  ]) {
    await a("register", { email, name: "B", password: weak }, 400);
  }
  await a("register", { email: "a@example.org", name: "A", password });
  await b("register", { email, name: "B", password });
  await a("family", { title: "Test" });
  await a("save", { recipe: examples[0] });
  const { code } = await a<{ code: string }>("invite", { email });
  const { recipes } = await a<State>("state");
  const id = recipes[0].id;
  await b("deleteRecipe", { id }, 404);
  await b("favorite", { id }, 400);
  assert.equal((await b<State>("state")).recipes.length, 0);
  await b("join", { code });
  await b("favorite", { id });
  assert.deepEqual((await a<State>("state")).recipes[0].fans, [email]);
  const date = "2026-01-02";
  await a("basket", { title: "Test", start: date, end: date });
  const basket = (await b<State>("state")).baskets[0].id;
  await b("meal", { date, basket, recipeId: id, count: 3, slot: "Dîner" });
  await a("meal", { basket, recipeId: id, count: 1 }, 409);
  await a("save", { recipe: examples[1] });
  const second = (await a<State>("state")).recipes[0].id;
  await a("meal", { basket, recipeId: second, count: 2 });
  const meal = (await b<State>("state")).baskets[0].meals.find(
    (m) => m.recipeId === second,
  )!;
  await b("meal", { ...meal, basket, recipeId: id }, 409);
  const before = await a<State>("state");
  const items = shopping(before.baskets[0], before.recipes);
  for (const { key } of items) await a("check", { basket, key, checked: true });
  await a("basket", { title: "Autre menu" });
  const other = (await b<State>("state")).baskets[0].id;
  await a("meal", { basket: other, recipeId: id, count: 2 });
  await b("deleteRecipe", { id });
  const after = await a<State>("state");
  assert.deepEqual(
    after.recipes.map((r) => r.id),
    [second],
  );
  assert.equal(after.baskets[0].meals.length, 0);
  assert.deepEqual(
    after.baskets[1].meals.map((m) => m.id),
    [meal.id],
  );
  const kept = shopping(after.baskets[1], after.recipes).map((i) => i.key);
  assert.ok(kept.length > 0 && kept.length < items.length);
  assert.deepEqual(after.baskets[1].checked.sort(), kept.sort());
  await a("deleteBasket", { basket: other });
  await b("leave");
  await b("deleteBasket", { basket }, 400);
  await a("deleteBasket", { basket });
  const remaining = await a<State>("state");
  assert.equal(remaining.baskets.length, 0);
  assert.equal(remaining.recipes.length, 1);
  await b("join", { code }, 400);
  await b("logout");
  await b("login", { email, password });
  assert.equal((await b<State>("state")).baskets.length, 0);
});

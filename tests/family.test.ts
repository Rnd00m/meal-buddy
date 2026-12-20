import { test } from "node:test";
import assert from "node:assert/strict";
import { database } from "./database.ts";
import { examples } from "../server/seed.ts";
import { shopping } from "../shared/model.ts";

test("Postgres migrations, family isolation, increments and shopping", async (t) => {
  const { db, register, client } = await database();
  t.after(() => db.close());
  const owner = await register("a@example.org", "A");
  const guest = await register("b@example.org", "B");
  const a = client(owner),
    b = client(guest);
  await a.write("family", { title: "Test" });
  await a.write("save", { recipe: examples[0] });
  const id = (await a.read()).recipes[0].id;
  assert.equal((await b.read()).recipes.length, 0);
  await assert.rejects(b.write("deleteRecipe", { id }), /introuvable/);
  const { code } = await a.write("invite", { email: "b@example.org" });
  await b.write("join", { code });
  assert.equal((await b.read()).recipes.length, 1);
  await b.write("favorite", { id });
  assert.deepEqual((await a.read()).recipes[0].fans, ["b@example.org"]);
  const { basketId: basket } = await b.write("meal", {
    title: "Menu",
    recipeId: id,
    count: 3,
  });
  await assert.rejects(
    a.write("meal", { basket, recipeId: id, count: 3 }),
    /déjà/,
  );
  await a.write("save", { recipe: examples[1] });
  const second = (await b.read()).recipes[0].id;
  await a.write("meal", { basket, recipeId: second, count: 2 });
  const before = await a.read();
  const meal = before.baskets[0].meals[1];
  await assert.rejects(
    b.write("meal", { ...meal, basket, recipeId: id }),
    /déjà/,
  );
  const { revision } = await a.sync();
  const key = shopping(before.baskets[0], before.recipes)[0].key;
  await b.write("check", { basket, key, checked: true });
  const delta = await a.sync(revision);
  assert.equal(delta.changes.length, 1);
  assert.deepEqual(delta.changes[0].body.checked, [key]);
  assert.equal((await a.sync(delta.revision)).changes.length, 0);
  const keys = shopping(before.baskets[0], before.recipes)
    .map((item) => item.key)
    .reverse();
  await b.write("reorder", { basket, keys, checked: false });
  assert.deepEqual((await a.read()).baskets[0].shoppingOrder, keys);
  assert.deepEqual((await a.read()).baskets[0].checked, [key]);
  await assert.rejects(
    a.write("reorder", { basket, keys: [key, key], checked: false }),
  );
  await assert.rejects(a.write("reorder", { basket, keys, checked: true }));
  await b.write("check", { basket, key: keys[0], checked: true });
  await a.write("reorder", { basket, keys: [keys[0], key], checked: true });
  assert.deepEqual((await b.read()).baskets[0].checked, [keys[0], key]);
  const { basketId: other } = await a.write("basket", {
    title: "Autre",
    defaultServings: 3,
  });
  await b.write("meal", { basket: other, recipeId: id, count: 4 });
  await b.write("deleteRecipe", { id });
  const after = await a.read();
  assert.equal(after.baskets[0].meals.length, 0);
  assert.deepEqual(
    after.baskets[1].meals.map((m) => m.id),
    [meal.id],
  );
  assert.deepEqual(
    after.recipes.map((r) => r.id),
    [second],
  );
  await b.write("leave");
  assert.equal((await b.read()).recipes.length, 0);
  await assert.rejects(b.write("join", { code }));
  await assert.rejects(b.write("deleteBasket", { basket }));
  await assert.rejects(b.write("reorder", { basket, keys, checked: false }));
  await a.write("deleteBasket", { basket });
  assert.equal((await a.read()).baskets.length, 1);
});

test("Private storage and Realtime policies follow family membership", async (t) => {
  const { db, register, client } = await database();
  t.after(() => db.close());
  const owner = await register("a@example.org", "A");
  const guest = await register("b@example.org", "B");
  const path = owner + "/00000000-0000-4000-8000-000000000001.webp";
  const a = client(owner),
    b = client(guest);
  async function asUser(uid: string, sql: string) {
    return db.transaction(async (tx) => {
      await tx.exec("set local role authenticated");
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [
        uid,
      ]);
      return (await tx.query(sql)).rows;
    });
  }
  assert.deepEqual(
    await asUser(guest, "select user_id from public.meal_signals"),
    [{ user_id: guest }],
  );
  const upload =
    "insert into storage.objects values ('meal-photos','" + path + "')";
  await assert.rejects(asUser(guest, upload));
  await asUser(owner, upload);
  const recipe = { ...examples[0], image: path };
  await assert.rejects(b.write("save", { recipe }));
  await a.write("save", { recipe });
  const view = "select name from storage.objects";
  assert.deepEqual(await asUser(guest, view), []);
  await a.write("family", { title: "F" });
  const { code } = await a.write("invite", { email: "b@example.org" });
  await b.write("join", { code });
  await b.read();
  assert.deepEqual(await asUser(guest, view), [{ name: path }]);
  assert.deepEqual(
    await asUser(guest, "delete from storage.objects returning name"),
    [],
  );
  await b.write("leave");
  assert.deepEqual(await asUser(guest, view), []);
  const id = (await a.read()).recipes[0].id;
  const { removedPhoto } = await a.write("save", { id, recipe: examples[1] });
  assert.equal(removedPhoto, path);
  assert.deepEqual(
    await asUser(owner, "delete from storage.objects returning name"),
    [{ name: path }],
  );
});

test("Galeries : validation, changement de couverture et nettoyage des fichiers", async (t) => {
  const { db, register, client } = await database();
  t.after(() => db.close());
  const owner = await register("photos@example.org", "Photographe");
  const user = client(owner);
  const a = owner + "/" + owner + ".webp";
  const b = owner + "/00000000-0000-4000-8000-000000000002.webp";
  await db.query(
    "insert into storage.objects values ('meal-photos',$1),('meal-photos',$2)",
    [a, b],
  );
  const recipe = { ...examples[0], image: a, extraImages: [b] };
  await user.write("saveGallery", { recipe });
  const first = (await user.read()).recipes[0];
  const id = first.id;
  assert.deepEqual(first.extraImages, [b]);
  for (const extraImages of [
    [a],
    [b, b],
    [examples[0].image],
    [b.replace("2.webp", "3.webp")],
    [null],
  ])
    await assert.rejects(
      user.write("saveGallery", { id, recipe: { ...recipe, extraImages } }),
    );
  await assert.rejects(user.write("save", { id, recipe: examples[1] }));
  const reordered = await user.write("saveGallery", {
    id,
    recipe: { ...recipe, image: b, extraImages: [a] },
  });
  assert.deepEqual(reordered.removedPhotos, []);
  await assert.rejects(
    user.write("save", { recipe: { ...examples[1], image: a } }),
  );
  const removed = await user.write("save", {
    id,
    recipe: { ...recipe, image: b, extraImages: [] },
  });
  assert.deepEqual(removed.removedPhotos, [a]);
  const urls = Array.from(
    { length: 6 },
    (_, i) => "https://example.org/" + i + ".jpg",
  );
  await assert.rejects(
    user.write("saveGallery", {
      id,
      recipe: { ...examples[1], extraImages: urls },
    }),
  );
  const changed = await user.write("saveGallery", {
    id,
    recipe: { ...examples[1], extraImages: urls.slice(1) },
  });
  assert.deepEqual(changed.removedPhotos, [b]);
  assert.deepEqual((await user.read()).recipes[0].extraImages, urls.slice(1));
});

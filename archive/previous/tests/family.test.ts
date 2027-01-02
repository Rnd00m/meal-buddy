import { readFile } from "node:fs/promises";
import { test } from "node:test";
import assert from "node:assert/strict";
import { database } from "./database.ts";
import { examples as samples } from "../server/seed.ts";
import { maxPhotoBytes } from "../shared/photos.ts";
import { normalizeIngredient } from "../shared/ingredients.ts";
import { shopping } from "../shared/model.ts";

const examples = samples.map((r) => ({ ...r, image: "" }));

test("Manual shopping items and history stay within the family", async (t) => {
  const { db, register, client } = await database();
  t.after(() => db.close());
  const a = client(await register("a@example.org", "A"));
  const b = client(await register("b@example.org", "B"));
  await a.write("family", { title: "Test" });
  const { basketId: basket } = await a.write("basket", {
    title: "Courses",
    defaultServings: 2,
  });
  const add = { basket, name: "Café", add: true };
  await a.write("manualItem", add);
  await assert.rejects(b.write("manualItem", add));
  assert.deepEqual((await b.sync()).shoppingHistory, []);
  const { code } = await a.write("invite", { email: "b@example.org" });
  await b.write("join", { code });
  await b.read();
  await b.write("manualItem", { ...add, name: " café " });
  await assert.rejects(a.write("manualItem", { ...add, name: " " }));
  const items = shopping((await b.read()).baskets[0], []);
  assert.deepEqual(items, [
    { key: "manual:Café", manualName: "Café", text: "Café" },
  ]);
  const key = items[0].key;
  await a.write("check", { basket, key, checked: true });
  await a.write("reorder", { basket, keys: [key], checked: false });
  const rename = { basket, original: "Café", name: "Café moulu" };
  await b.write("manualItem", rename);
  const updated = (await a.read()).baskets[0];
  assert.deepEqual(updated.manualItems, ["Café moulu"]);
  assert.deepEqual(updated.checked, ["manual:Café moulu"]);
  assert.deepEqual(updated.shoppingOrder, updated.checked);
  await assert.rejects(a.write("manualItem", rename));
  await a.write("manualItem", add);
  await assert.rejects(
    b.write("manualItem", { ...rename, name: "café MOULU" }),
  );
  await b.write("manualItem", { ...add, add: false });
  await b.write("manualItem", { ...add, name: rename.name, add: false });
  const empty = (await a.read()).baskets[0];
  assert.deepEqual(empty.checked, []);
  assert.deepEqual(empty.shoppingOrder, []);
  assert.deepEqual(shopping(empty, []), []);
  await a.write("deleteBasket", { basket });
  assert.deepEqual((await b.sync()).shoppingHistory, ["Café", "Café moulu"]);
});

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
  assert.equal(delta.changes[0].kind, "baskets");
  assert.deepEqual(delta.changes[0].body?.checked, [key]);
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
  const bucket = await db.query(
    "select file_size_limit,public from storage.buckets where id='meal-photos'",
  );
  assert.deepEqual(bucket.rows, [
    { file_size_limit: maxPhotoBytes, public: false },
  ]);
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
    [samples[0].image],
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
  await assert.rejects(
    user.write("save", { id, recipe: samples[1] }),
    /Supabase/,
  );
  const originals = [samples[0].image, samples[1].image];
  await assert.rejects(
    user.write("saveGallery", {
      id,
      recipe: { ...samples[0], extraImages: originals.slice(1) },
    }),
    /Supabase/,
  );
  // Simulate a gallery saved by an earlier release.
  await db.query(
    "update meal_buddy.items set body=body || $1::jsonb where id=$2",
    [
      JSON.stringify({ image: originals[0], extraImages: originals.slice(1) }),
      id,
    ],
  );
  const { basketId: basket } = await user.write("meal", {
    title: "Menu",
    recipeId: id,
    count: 2,
  });
  const key = shopping((await user.read()).baskets[0], [first])[0].key;
  await user.write("check", { basket, key, checked: true });
  await user.write("favorite", { id });
  await assert.rejects(
    user.write("archivePhotos", { id, originals, paths: [a, a] }),
  );
  await assert.rejects(
    user.write("archivePhotos", {
      id,
      originals,
      paths: [a, b.replace("2.webp", "3.webp")],
    }),
  );
  await user.write("archivePhotos", { id, originals, paths: [a, b] });
  await assert.rejects(
    user.write("archivePhotos", { id, originals, paths: [a, b] }),
    /modifiée/,
  );
  const archived = await user.read();
  assert.equal(archived.recipes[0].image, a);
  assert.deepEqual(archived.recipes[0].extraImages, [b]);
  assert.equal(archived.recipes[0].fans?.length, 1);
  assert.deepEqual(archived.baskets[0].checked, [key]);
  const deleted = await user.write("deleteRecipe", { id });
  assert.deepEqual(deleted.removedPhotos?.sort(), [a, b].sort());
});

test("Tags partagés, isolation, renommage et suppression synchronisée", async (t) => {
  const { db, register, client } = await database();
  t.after(() => db.close());
  const a = client(await register("owner@example.org", "A"));
  const b = client(await register("guest@example.org", "B"));
  const tag = { name: "Rapide", color: "#218477" };
  const { id } = await a.write("saveTag", tag);
  await assert.rejects(
    a.write("saveTag", { ...tag, name: " RAPIDE " }),
    /existe/,
  );
  await assert.rejects(
    a.write("saveTag", { name: "Test", color: "red" }),
    /invalide/,
  );
  const recipe = { ...examples[0], tagIds: [id] };
  await assert.rejects(b.write("save", { recipe }), /Tags invalides/);
  await assert.rejects(b.write("deleteTag", { id }), /introuvable/);
  await a.write("family", { title: "Test" });
  const { code } = await a.write("invite", { email: "guest@example.org" });
  await b.write("join", { code });
  assert.deepEqual((await b.read()).tags, [{ id, ...tag }]);
  await b.write("save", { recipe });
  await a.write("save", { recipe: { ...examples[1], tagIds: [id] } });
  const rid = (await a.read()).recipes[0].id;
  await a.write("save", { id: rid, recipe: examples[1] });
  assert.deepEqual((await b.read()).recipes[0].tagIds, [id]);
  const { revision } = await a.sync();
  await b.write("saveTag", { id, name: "Express", color: "#009900" });
  const delta = await a.sync(revision);
  assert.deepEqual(
    delta.changes.map((c) => c.body),
    [{ name: "Express", color: "#009900" }],
  );
  await a.write("deleteTag", { id });
  assert.equal((await b.sync(delta.revision)).changes.length, 3);
  const state = await b.read();
  assert.equal(state.tags.length, 0);
  assert.deepEqual(
    state.recipes.map((r) => r.tagIds),
    [[], []],
  );
  await assert.rejects(a.write("save", { recipe }), /Tags invalides/);
});

test("Tags depuis la fiche sans modifier les courses ni les autres tags", async (t) => {
  const { db, register, client } = await database();
  t.after(() => db.close());
  const a = client(await register("owner@example.org", "A"));
  const b = client(await register("guest@example.org", "B"));
  await a.write("save", { recipe: examples[0] });
  const recipe = (await a.read()).recipes[0];
  const id = recipe.id;
  const tag = { name: "Rapide", color: "#c45323" };
  const first = (await a.write("saveTag", tag)).id;
  const second = (await a.write("saveTag", { ...tag, name: "Facile" })).id;
  const foreign = (await b.write("saveTag", tag)).id;
  const patch = { id, added: [first], removed: [] };
  await assert.rejects(b.write("patchRecipeTags", patch), /introuvable/);
  await assert.rejects(
    a.write("patchRecipeTags", { ...patch, added: [foreign] }),
    /invalides/,
  );
  await a.write("family", { title: "Test" });
  const { code } = await a.write("invite", { email: "guest@example.org" });
  await b.write("join", { code });
  await b.read();
  const { basketId: basket } = await a.write("meal", {
    title: "Menu",
    recipeId: id,
    count: 2,
  });
  await a.write("check", { basket, key: "sel", checked: true });
  const { revision } = await a.sync();
  await b.write("patchRecipeTags", patch);
  await a.write("patchRecipeTags", { ...patch, added: [second] });
  assert.deepEqual((await b.read()).recipes[0], {
    ...recipe,
    tagIds: [first, second],
  });
  await b.write("patchRecipeTags", { id, added: [], removed: [first] });
  const delta = await a.sync(revision);
  assert.equal(delta.changes.length, 1);
  assert.equal(delta.changes[0].kind, "recipes");
  assert.deepEqual(delta.changes[0].body?.tagIds, [second]);
  assert.deepEqual((await a.read()).baskets[0].checked, ["sel"]);
});

test("Ordre des tags partagé, conservé au renommage et limité à la famille", async (t) => {
  const { db, register, client } = await database();
  t.after(() => db.close());
  const a = client(await register("owner@example.org", "A"));
  const b = client(await register("guest@example.org", "B"));
  const color = "#ff4400";
  const first = (await a.write("saveTag", { name: "Rapide", color })).id;
  const second = (await a.write("saveTag", { name: "Express", color })).id;
  const foreign = (await b.write("saveTag", { name: "Perso", color })).id;
  for (const ids of [[first], [first, first], [first, foreign]]) {
    await assert.rejects(a.write("reorderTags", { ids }), /changé/);
  }
  await a.write("family", { title: "Test" });
  const { code } = await a.write("invite", { email: "guest@example.org" });
  await b.write("join", { code });
  await b.read();
  const { revision } = await a.sync();
  await b.write("reorderTags", { ids: [first, second] });
  const delta = await a.sync(revision);
  assert.equal(delta.changes.length, 2);
  assert.deepEqual(
    delta.changes.map((c) => c.kind === "tags" && c.body?.position),
    [1, 2],
  );
  await a.write("saveTag", { id: first, name: "Facile", color });
  assert.equal(
    (await b.read()).tags.find((tag) => tag.id === first)?.position,
    1,
  );
  await a.write("deleteTag", { id: first });
  await assert.rejects(
    b.write("reorderTags", { ids: [second, first] }),
    /changé/,
  );
});

test("Removing the expired Marmiton thumbnail preserves valid galleries and incremental sync", async (t) => {
  const { db, client, register } = await database();
  t.after(() => db.close());
  const user = client(await register("example@example.org", "A"));
  const placeholder =
    "https://www.marmiton.org/assets/images/default-recipe-picture_80x80-6PRRwF3.jpg";
  for (const recipe of examples.slice(0, 2))
    await user.write("save", { recipe });
  const [first, other] = (await user.read()).recipes;
  await db.query(
    "update meal_buddy.items set body=body || $1::jsonb where id=$2",
    [JSON.stringify({ image: placeholder }), first.id],
  );
  await db.query(
    "update meal_buddy.items set body=body || $1::jsonb where id=$2",
    [JSON.stringify({ image: samples[1].image }), other.id],
  );
  const before = await user.sync();
  const sql = await readFile(
    "supabase/migrations/20261222215356_remove_unavailable_marmiton_placeholder.sql",
    "utf8",
  );
  await db.exec(sql);
  const after = await user.sync(before.revision);
  assert.equal(after.changes.length, 1);
  assert.equal(after.changes[0].id, first.id);
  assert.equal(after.changes[0].kind, "recipes");
  assert.equal(after.changes[0].body?.image, "");
  assert.notEqual(after.stamp, before.stamp);
  await db.exec(sql);
  assert.equal((await user.sync(after.revision)).changes.length, 0);
});

test("Description facultative, édition par un ancien client et suppression", async (t) => {
  const { db, client, register } = await database();
  t.after(() => db.close());
  const user = client(await register("description@example.org", "A"));
  const recipe = examples[0];
  await user.write("save", {
    recipe: { ...recipe, description: "  Sauce maison.\nServir chaud.  " },
  });
  const [saved] = (await user.read()).recipes;
  assert.equal(saved.description, "Sauce maison.\nServir chaud.");
  const id = saved.id;
  await user.write("save", { id, recipe });
  assert.equal((await user.read()).recipes[0].description, saved.description);
  const descriptionHtml =
    "<h1><strong>Sauce maison.</strong></h1><h2><em>Servir</em> <u>chaud.</u></h2>";
  await user.write("save", {
    id,
    recipe: { ...recipe, description: saved.description, descriptionHtml },
  });
  await user.write("save", { id, recipe });
  assert.equal((await user.read()).recipes[0].descriptionHtml, descriptionHtml);
  await assert.rejects(
    user.write("save", {
      id,
      recipe: {
        ...recipe,
        description: "Test",
        descriptionHtml: '<p onclick="alert(1)">Test</p>',
      },
    }),
    /Format de description/,
  );
  for (const description of [false, null, "a".repeat(2001)]) {
    await assert.rejects(
      user.write("save", { id, recipe: { ...recipe, description } }),
      /Description invalide/,
    );
  }
  await user.write("save", { id, recipe: { ...recipe, description: " " } });
  assert.equal((await user.read()).recipes[0].description, "");
  assert.equal((await user.read()).recipes[0].descriptionHtml, undefined);
});

test("Reprise des ingrédients existants sans perte ni nouvelle révision au second passage", async (t) => {
  const { db, client, register } = await database();
  t.after(() => db.close());
  const user = client(await register("ingredients@example.org", "A"));
  const ingredients = [
    { qty: 1, unit: "", name: "sachet de levure traditionnelle" },
    { qty: 1, unit: "pincée", name: "de sel" },
    { qty: 2, unit: "cuillères à soupe", name: "Nutella" },
    { qty: 250, unit: "g", name: "Épinard (frais)" },
    { qty: 1, unit: "", name: "filet de poulet" },
    { qty: 2, unit: "", name: "petites poignées de noix" },
    { qty: 1, unit: "", name: "botte d’asperges" },
    { qty: null, unit: "", name: "Poivre du moulin" },
  ];
  await user.write("save", { recipe: { ...examples[0], ingredients } });
  const before = await user.sync();
  const sql = await readFile(
    "supabase/migrations/20261223213000_normalize_recipe_ingredients.sql",
    "utf8",
  );
  await db.exec(sql);
  const after = await user.sync(before.revision);
  assert.equal(after.changes.length, 1);
  assert.notEqual(after.stamp, before.stamp);
  assert.deepEqual(
    after.changes[0].kind === "recipes" && after.changes[0].body?.ingredients,
    ingredients.map(normalizeIngredient),
  );
  await db.exec(sql);
  assert.equal((await user.sync(after.revision)).changes.length, 0);
});

test("Les durées sont validées et préservées lors des modifications par un ancien client", async (t) => {
  const { db, client, register } = await database();
  t.after(() => db.close());
  const user = client(await register("time@example.org", "A"));
  const recipe = {
    ...examples[0],
    prepMinutes: 15,
    cookMinutes: 20,
    minutes: 99,
  };
  await user.write("save", { recipe });
  const read = async () => (await user.read()).recipes[0];
  const saved = await read();
  const id = saved.id;
  assert.equal(saved.minutes, 35);
  const legacy = {
    ...recipe,
    minutes: 35,
    prepMinutes: undefined,
    cookMinutes: undefined,
  };
  await user.write("save", { id, recipe: legacy });
  assert.equal((await read()).prepMinutes, 15);
  assert.equal((await read()).cookMinutes, 20);
  await user.write("save", { id, recipe: { ...legacy, minutes: 50 } });
  assert.equal((await read()).prepMinutes, undefined);
  assert.equal((await read()).minutes, 50);
  await user.write("save", { id, recipe: { ...recipe, cookMinutes: 0 } });
  assert.equal((await read()).minutes, 15);
  assert.equal((await read()).cookMinutes, 0);
  for (const cookMinutes of [-1, 1.5, 10000, "5", null]) {
    await assert.rejects(
      user.write("save", { id, recipe: { ...recipe, cookMinutes } }),
      /Durée invalide/,
    );
  }
});

test("Les inscriptions nécessitent une invitation unique émise par un compte confirmé et autorisé", async (t) => {
  const { db, client, admin, rpc, register } = await database();
  t.after(() => db.close());
  const issue = (id: string) => rpc(id, "meal_issue_signup", {});
  assert.equal((await client(admin).read()).canInvite, true);
  await assert.rejects(
    db.query(
      "insert into auth.users values(gen_random_uuid(),'x@example.org','{}',null)",
    ),
    /Invitation requise/,
  );
  const token = await issue(admin);
  const guest = await register("guest@example.org", "Invité", token);
  await assert.rejects(
    register("other@example.org", "B", token),
    /Invitation invalide/,
  );
  const profile = await client(guest).read();
  assert.equal(profile.owner, true);
  assert.equal(profile.canInvite, false);
  await assert.rejects(issue(guest), /Accès refusé/);
  await assert.rejects(
    db.exec(
      "begin; set local role anon; select public.meal_issue_signup(); commit;",
    ),
    /permission denied/,
  );
  await db.exec("rollback");
  const expired = await issue(admin);
  await db.exec(
    "update meal_buddy.signup_invitations set expires_at=now()-interval '1 minute'",
  );
  await assert.rejects(
    register("late@example.org", "B", expired),
    /Invitation invalide/,
  );
  const family = client(guest);
  await family.write("family", { title: "Cuisine" });
  const { code } = await family.write("invite", {
    email: "family@example.org",
  });
  await assert.rejects(
    register("family@example.org", "B", code),
    /Invitation invalide/,
  );
  const row = await db.query(
    "select raw_user_meta_data from auth.users where id=$1",
    [guest],
  );
  assert.deepEqual(row.rows, [{ raw_user_meta_data: { name: "Invité" } }]);
  await db.query("update auth.users set email_confirmed_at=null where id=$1", [
    admin,
  ]);
  await assert.rejects(issue(admin), /Accès refusé/);
});

test("Aucune permission par défaut, attribution individuelle et révocation en temps réel", async (t) => {
  const { db, client, admin, rpc, register, setInvites } = await database({
    grantInvites: false,
  });
  t.after(() => db.close());
  const issue = (id: string) => rpc(id, "meal_issue_signup", {});
  const initial = await client(admin).sync();
  assert.equal(initial.canInvite, false);
  await assert.rejects(issue(admin), /Accès refusé/);
  assert.equal((await setInvites("ADMIN@example.org", true)).rows.length, 1);
  assert.equal((await setInvites("admin@example.org", true)).rows.length, 0);
  const granted = await client(admin).sync();
  assert.equal(granted.canInvite, true);
  assert.notEqual(granted.stamp, initial.stamp);
  const guest = await register(
    "guest@example.org",
    "Invité",
    await issue(admin),
  );
  await db.query(
    "insert into meal_buddy.user_permissions select profile_no,'another_permission' from meal_buddy.profiles where id=$1",
    [guest],
  );
  await assert.rejects(issue(guest), /Accès refusé/);
  await assert.rejects(
    db.transaction(async (tx) => {
      await tx.exec("set local role authenticated");
      await tx.exec(
        "insert into meal_buddy.user_permissions values (1,'invite_users')",
      );
    }),
    /permission denied/,
  );
  await setInvites("guest@example.org", true);
  assert.notEqual(await issue(admin), await issue(guest));
  const before = await client(guest).sync();
  await setInvites("guest@example.org", false);
  const after = await client(guest).sync();
  assert.notEqual(after.stamp, before.stamp);
  assert.equal(after.canInvite, false);
  await assert.rejects(issue(guest), /Accès refusé/);
  assert.equal((await client(admin).sync()).canInvite, true);
  assert.equal(
    (
      await db.query(
        "select permission from meal_buddy.user_permissions where permission='another_permission'",
      )
    ).rows.length,
    1,
  );
});

test("Family QRs are distinct from signup links and require acceptance or verified signup", async (t) => {
  const { db, client, admin, rpc, register, createUser } = await database();
  t.after(() => db.close());
  const owner = client(admin);
  await owner.write("family", { title: "Martin" });
  const issue = async (user = owner) => (await user.write("invite")).code;
  const preview = (token: string) => rpc("", "meal_family_preview", { token });
  const expired = await issue();
  await db.query("update meal_buddy.invites set expires=now() where code=$1", [
    expired,
  ]);
  assert.equal(await preview(expired), null);
  await assert.rejects(
    createUser("expired@example.org", { family_invitation: expired }),
  );
  const code = await issue();
  assert.deepEqual(await preview(code), { name: "Martin", canSignup: true });
  const personal = await rpc(admin, "meal_issue_signup", {});
  assert.equal(await preview(personal), null);
  await assert.rejects(
    createUser("bad@example.org", { family_invitation: personal }),
  );
  await assert.rejects(
    createUser("bad@example.org", {
      family_invitation: code,
      signup_invitation: personal,
    }),
  );
  await assert.rejects(register("bad@example.org", "Bad", code));
  const guest = client(await register("guest@example.org", "Guest", personal));
  assert.equal((await guest.read()).family, "");
  await guest.write("save", { recipe: examples[1] });
  const personalId = (await guest.read()).recipes[0].id;
  await guest.write("join", { code });
  assert.equal(await preview(code), null);
  assert.equal((await guest.read()).family, "Martin");
  await assert.rejects(guest.write("family", { title: "Other" }));
  await assert.rejects(owner.write("family", { title: "Other" }));
  await assert.rejects(guest.write("deleteFamily"));
  await guest.write("save", { recipe: examples[0] });
  const id = (await owner.read()).recipes[0].id;
  await guest.write("favorite", { id });
  await owner.write("favorite", { id });
  await guest.write("meal", { title: "Menu", recipeId: id, count: 3 });
  const another = await issue();
  const pending = await createUser("new@example.org", {
    name: "New",
    family_invitation: another,
  });
  const confirm = (id: string) =>
    db.query("update auth.users set email_confirmed_at=now() where id=$1", [
      id,
    ]);
  assert.equal((await client(pending).read()).family, "");
  assert.equal(await preview(another), null);
  await assert.rejects(
    createUser("again@example.org", { family_invitation: another }),
  );
  await confirm(pending);
  assert.equal((await client(pending).read()).family, "Martin");
  const unused = await issue();
  const cancelled = await createUser("later@example.org", {
    name: "Later",
    family_invitation: await issue(),
  });
  const other = client(await register("other@example.org", "Other"));
  await other.write("family", { title: "Other" });
  await assert.rejects(other.write("join", { code: unused }));
  await owner.write("deleteFamily");
  assert.equal(await preview(unused), null);
  await confirm(cancelled);
  for (const user of [owner, guest, client(pending), client(cancelled)])
    assert.equal((await user.read()).family, "");
  const restored = await owner.read();
  assert.equal(restored.baskets.length, 1);
  assert.equal(restored.recipes[0].id, id);
  assert.deepEqual(restored.recipes[0].fans, ["admin@example.org"]);
  assert.deepEqual(
    (await guest.read()).recipes.map((r) => r.id),
    [personalId],
  );
  await guest.write("family", { title: "New family" });
});

test("Only authorized issuers permit family signup, only creators remove members", async (t) => {
  const { db, client, admin, rpc, register, createUser, setInvites } =
    await database();
  t.after(() => db.close());
  const owner = client(admin);
  const guest = client(await register("guest@example.org", "Guest"));
  const second = client(await register("other@example.org", "Other"));
  await owner.write("family", { title: "Test" });
  const issue = async (user = owner) =>
    (await user.write("invite", { allows_signup: true })).code;
  const preview = (token: string) => rpc("", "meal_family_preview", { token });
  await guest.write("join", { code: await issue() });
  await guest.read();
  const restricted = await issue(guest);
  assert.deepEqual(await preview(restricted), {
    name: "Test",
    canSignup: false,
  });
  const signup = (code: string) =>
    createUser("test@example.org", { family_invitation: code });
  await assert.rejects(signup(restricted), /compte existant/);
  await setInvites("guest@example.org", true);
  await assert.rejects(signup(restricted), /compte existant/);
  const enabled = await issue(guest);
  assert.deepEqual(await preview(enabled), { name: "Test", canSignup: true });
  await setInvites("guest@example.org", false);
  await assert.rejects(signup(enabled), /compte existant/);
  await second.write("join", { code: restricted });
  assert.equal((await second.read()).family, "Test");
  const keys = (await owner.read()).memberKeys!;
  const member = keys["Guest · guest@example.org"];
  assert.ok(member);
  assert.equal((await guest.read()).memberKeys, null);
  await assert.rejects(second.write("removeMember", { member }));
  await assert.rejects(owner.write("removeMember", { member: "1" }));
  await guest.write("save", { recipe: examples[0] });
  const id = (await guest.read()).recipes[0].id;
  await guest.write("favorite", { id });
  const before = (await guest.sync()).stamp;
  await owner.write("removeMember", { member });
  assert.notEqual((await guest.sync()).stamp, before);
  assert.equal(await preview(enabled), null);
  assert.deepEqual((await owner.read()).recipes[0].fans, []);
  assert.equal((await guest.read()).family, "");
  assert.equal((await second.read()).family, "Test");
  await second.write("leave");
  assert.equal((await second.read()).family, "");
  await owner.write("deleteFamily");
});

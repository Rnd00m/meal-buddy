import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import {
  freeze,
  verify,
  cutover,
  rollback,
} from "../scripts/migration/v1-to-v2/rehearsal.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { drizzle } from "drizzle-orm/pglite";
import { database } from "./database.ts";
import { examples } from "../server/seed.ts";
import {
  prepare,
  migrate,
  selectNext,
} from "../scripts/migration/v1-to-v2/import.ts";
import {
  sql,
  rows,
  one,
  v7,
  guard,
} from "../scripts/migration/v1-to-v2/sql.ts";
import { current } from "../server/domains/sync/actor.ts";
import { snapshot } from "../server/domains/sync/snapshot.ts";
test("V2 • import, contrôle, rejeu, suppression et ouverture", async (t) => {
  const { db, client, admin, register } = await database();
  t.after(() => db.close());
  const target = drizzle(db);
  const another = await register("b@example.org", "B");
  const user = client(admin);
  await user.write("save", { recipe: { ...examples[0], image: "" } });
  const id = (await user.read()).recipes[0].id;
  await user.write("favorite", { id });
  await user.write("meal", { recipeId: id, title: "Menu", count: 2 });
  const backup = await db.dumpDataDir();
  const restored = new PGlite({ loadDataDir: backup });
  t.after(() => restored.close());
  const clone = drizzle(restored);
  await clone.transaction(prepare);
  const reference = await clone.transaction(migrate);
  await target.transaction(prepare);
  const first = await target.transaction(migrate);
  assert.deepEqual(first, reference);
  const before = await rows(
    target,
    sql`select * from meal_buddy_next.mapping order by target`,
  );
  assert.deepEqual(await target.transaction(migrate), first);
  assert.deepEqual(
    await rows(
      target,
      sql`select * from meal_buddy_next.mapping order by target`,
    ),
    before,
  );
  await target.transaction(async (tx) => {
    await selectNext(tx);
    const a = await current(tx, admin);
    assert.match(a.space, /^.{14}7/);
    const state = await snapshot(tx, a);
    assert.equal(state.changes.length, 2);
    const r = state.changes.find((row) => row.kind === "recipes");
    assert.ok(r?.kind === "recipes" && r.body?.isFavorite);
    const b = await current(tx, another);
    assert.notEqual(b.space, a.space);
  });
  await assert.rejects(
    target.transaction(async (tx) => {
      await selectNext(tx);
      await tx.execute(
        sql`insert into users values(gen_random_uuid(),'x','x',true)`,
      );
    }),
  );
  await assert.rejects(
    target.transaction(async (tx) => {
      await selectNext(tx);
      const a = await current(tx, admin);
      const b = await current(tx, another);
      await tx.execute(
        sql`insert into favorites select ${b.space},${b.person},id from recipes where book=${a.space}`,
      );
    }),
  );
  await assert.rejects(
    target.transaction(async (tx) => {
      await selectNext(tx);
      await tx.execute(sql`update recipes set title='Divergence'`);
      await verify(tx);
    }),
    /modifiées/,
  );
  await target.transaction(freeze);
  await assert.rejects(user.write("deleteRecipe", { id }));
  await target.transaction(migrate);
  await target.transaction(verify);
  await target.transaction(cutover);
  await target.transaction(rollback);
  await user.write("deleteRecipe", { id });
  const second = await target.transaction(migrate);
  assert.equal(
    second.books.reduce((n, b) => n + b.recipes, 0),
    0,
  );
  await target.transaction(freeze);
  await target.transaction(migrate);
  await target.transaction(verify);
  await target.transaction(cutover);
  await target.transaction(async (tx) => {
    await tx.execute(sql`set local search_path=meal_buddy,pg_catalog`);
    await tx.execute(
      sql`update deployment set opened=true, generation=${v7()}`,
    );
    await guard(tx);
    assert.ok(
      (await one(tx, sql`select first_write from deployment`)).first_write,
    );
  });
  await assert.rejects(target.transaction(rollback), /absente ou ambiguë/);
});

test("Variante ownership • reprise des favoris relationnels", async (t) => {
  const { db, client, admin } = await database();
  t.after(() => db.close());
  const u = client(admin);
  await u.write("save", { recipe: { ...examples[0], image: "" } });
  await u.write("favorite", { id: (await u.read()).recipes[0].id });
  await db.exec(await readFile("tests/fixtures/ownership.sql", "utf8"));
  const target = drizzle(db);
  await target.transaction(prepare);
  assert.equal((await target.transaction(migrate)).variant, "ownership");
  assert.equal(
    (await rows(target, sql`select * from meal_buddy_next.favorites`)).length,
    1,
  );
});

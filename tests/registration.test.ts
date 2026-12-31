import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { readFile } from "node:fs/promises";
import { prepare } from "../scripts/migration/v1-to-v2/import.ts";
import { digest, sql, one, v7 } from "../scripts/migration/v1-to-v2/sql.ts";
import { confirmReservation } from "../server/domains/families/invitations.ts";
import { current } from "../server/domains/sync/actor.ts";

test("Inscription • réservation historique unique, maintenance et confirmation rejouable", async (t) => {
  const pg = new PGlite();
  t.after(() => pg.close());
  const db = drizzle(pg);
  await db.transaction(prepare);
  await pg.exec(
    "alter schema meal_buddy_next rename to meal_buddy; create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);set search_path=meal_buddy,pg_catalog;",
  );
  await pg.exec(
    await readFile("scripts/migration/v1-to-v2/auth-adapter.sql", "utf8"),
  );
  const code = v7(),
    user = v7();
  await db.execute(
    sql`insert into invitations(digest,expires,allows_signup,legacy) values(${digest(code)},now()+interval '1 hour',true,true)`,
  );
  const create = (id: string) =>
    pg.query("insert into auth.users values($1,'test@example.org',null,$2)", [
      id,
      JSON.stringify({ name: "Test", signup_invitation: code }),
    ]);
  await assert.rejects(create(user));
  await pg.exec("update deployment set opened=true");
  await create(user);
  await assert.rejects(create(v7()));
  await assert.rejects(current(db, user));
  await pg.exec("update auth.users set email_confirmed_at=now()");
  await db.transaction((tx) => confirmReservation(tx, user));
  await db.transaction((tx) => confirmReservation(tx, user));
  assert.equal((await current(db, user)).canInvite, false);
  assert.equal(
    (await one(db, sql`select count(*)::text n from invitations`)).n,
    "0",
  );
});

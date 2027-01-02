// Isolated PostgreSQL instance used exclusively for local HTTP tests.
import { Client } from "pg";
import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import {
  initialize,
  bootstrap,
  migrationConfig,
} from "../scripts/database/setup.ts";
import { confirmedAccount } from "../scripts/database/supabase.ts";
import { getCurrentActor } from "../server/domains/authorization/actor.ts";
import { createRecipe } from "../server/domains/recipes/recipe.service.ts";
import { examples } from "../server/seed.ts";
const options = { host: "127.0.0.1", port: 5489, user: "tester" };
const admin = new Client({ ...options, database: "postgres" });
await admin.connect();
try {
  await admin.query("create database meal_buddy_test");
  await admin.query(
    "comment on database meal_buddy_test is 'meal-buddy:disposable'",
  );
} finally {
  await admin.end();
}
const client = new Client({ ...options, database: "meal_buddy_test" });
await client.connect();
try {
  await client.query(
    "create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz)",
  );
  await client.query(
    "insert into auth.users values($1,'test@example.org',now())",
    [randomUUID()],
  );
  const db = drizzle(client);
  await migrate(db, migrationConfig);
  await initialize(db);
  await db.transaction(async (tx) => {
    const account = await confirmedAccount(tx, "test@example.org");
    await bootstrap(tx, account);
    await createRecipe(tx, await getCurrentActor(tx, account.subject), {
      ...examples[0],
      image: "",
    });
  });
} finally {
  await client.end();
}

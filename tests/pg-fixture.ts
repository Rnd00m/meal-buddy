// Synthetic V1 only, on a fresh isolated local cluster with no existing roles.
import { Client } from "pg";
import { readFile, readdir } from "node:fs/promises";
import { examples } from "../server/seed.ts";
import { randomUUID } from "node:crypto";
const options = { host: "127.0.0.1", port: 5489, user: "tester" };
const admin = new Client({ ...options, database: "postgres" });
const db = new Client({ ...options, database: "meal_buddy_rehearsal" });
await admin.connect();
try {
  await admin.query("create database meal_buddy_rehearsal");
  await admin.query(
    "comment on database meal_buddy_rehearsal is 'meal-buddy:disposable:v2'",
  );
} finally {
  await admin.end();
}
await db.connect();
try {
  await db.query(await readFile("tests/fixtures/provider.sql", "utf8"));
  const id = randomUUID();
  for (const file of (await readdir("supabase/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    if (file.endsWith("_invitation_only_signup.sql"))
      await db.query(
        "insert into auth.users values($1,'test@example.org','{}',now())",
        [id],
      );
    await db.query(await readFile("supabase/migrations/" + file, "utf8"));
  }
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  await db.query("select public.meal_change('save',$1,$2)", [
    { recipe: { ...examples[0], image: "" } },
    id,
  ]);
} finally {
  await db.end();
}

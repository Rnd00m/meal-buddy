import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { TestContext } from "node:test";
import { initialize, migrationConfig } from "../scripts/database/setup.ts";

export async function database(t: TestContext) {
  const pg = new PGlite();
  t.after(() => pg.close());
  const db = drizzle(pg);
  await migrate(db, migrationConfig);
  await initialize(db);
  return { db, pg };
}

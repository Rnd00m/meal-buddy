import { databaseConfigured } from "./config.ts";
import { drizzle } from "drizzle-orm/node-postgres";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import { ensure } from "../errors.ts";

// Only operations common to node-postgres and PGlite are needed by repositories.
export type Db = Pick<
  PgDatabase<PgQueryResultHKT>,
  "select" | "insert" | "update" | "delete" | "execute"
>;
let pool: Pool | undefined;
export async function transaction<T>(
  write: boolean,
  fn: (db: Db) => Promise<T>,
) {
  ensure(
    databaseConfigured(process.env.DATABASE_URL),
    "Base indisponible.",
    503,
  );
  pool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 3,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 5000,
  });
  return drizzle(pool).transaction(
    fn,
    write ? {} : { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

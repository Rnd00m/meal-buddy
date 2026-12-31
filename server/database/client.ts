import { sql, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import { ensure, required } from "../errors.ts";
import { deployment } from "./schema/index.ts";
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
  ensure(process.env.DATABASE_URL, "Base indisponible.", 503);
  pool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 3,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 5000,
  });
  return drizzle(pool).transaction(
    async (tx) => {
      await tx.execute(sql`set local search_path=meal_buddy,pg_catalog`);
      if (write) await guard(tx);
      return fn(tx);
    },
    write ? {} : { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
export async function guard(db: Db) {
  await db.execute(sql`select pg_advisory_xact_lock_shared(760224)`);
  const [state] = await db
    .select({ firstWrite: deployment.firstWrite })
    .from(deployment)
    .where(eq(deployment.opened, true));
  ensure(state, "Maintenance en cours.", 503);
  if (!state.firstWrite)
    required(
      await db
        .update(deployment)
        .set({ firstWrite: sql`coalesce(${deployment.firstWrite},now())` })
        .where(eq(deployment.opened, true))
        .returning({ id: deployment.generation }),
    );
}

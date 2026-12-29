import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { sql, type SQL } from "drizzle-orm";
import type { Cookbook } from "../cookbook.ts";
import { lockedBook } from "../database/records.ts";
import { changeRecipe, recipeActions } from "../recipes.ts";
import { changeBasket, basketActions } from "../baskets.ts";
import type { Snapshot } from "../../shared/api.ts";
import { readBook } from "../database/read.ts";
import { changeTag, tagActions } from "../tags.ts";
let pool: Pool | undefined;
export function postgresCookbook(uid: string): Cookbook {
  pool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 3,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 5000,
  });
  const db = drizzle(pool);
  async function run<T>(statement: SQL): Promise<T> {
    return db.transaction(async (tx) => {
      await tx.execute(sql`set local role authenticated`);
      await tx.execute(
        sql`select set_config('request.jwt.claim.sub',${uid},true), set_config('request.jwt.claims',${JSON.stringify({ sub: uid, role: "authenticated" })},true)`,
      );
      const rows = await tx.execute<{ value: T }>(
        sql`select ${statement} as value`,
      );
      return rows.rows[0].value;
    });
  }
  return {
    async sync(space, since) {
      if (process.env.COOKBOOK_BACKEND === "drizzle")
        return db.transaction((tx) => readBook(tx, uid, space, since), {
          isolationLevel: "repeatable read",
          accessMode: "read only",
        });
      return run<Snapshot>(
        sql`public.meal_sync(${space}::uuid,${since}::bigint)`,
      );
    },
    change: (action, args, expected) => {
      const handler = recipeActions.has(action)
        ? changeRecipe
        : basketActions.has(action)
          ? changeBasket
          : tagActions.has(action)
            ? changeTag
            : null;
      if (handler && process.env.COOKBOOK_BACKEND === "drizzle")
        return db.transaction(async (tx) => {
          const book = await lockedBook(tx, uid, expected);
          const result = await handler(book, action, args);
          return { ...result, stamp: await book.publish() };
        });
      return run(
        sql`public.meal_change(${action},${JSON.stringify(args)}::jsonb,${expected}::uuid)`,
      );
    },
    preview: (token) => run(sql`public.meal_family_preview(${token}::uuid)`),
    signup: () => run(sql`public.meal_issue_signup()`),
  };
}

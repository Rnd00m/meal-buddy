import {
  pgSchema,
  uuid,
  text,
  bigint,
  jsonb,
  type PgDatabase,
  type PgQueryResultHKT,
} from "drizzle-orm/pg-core";
import { and, eq, sql } from "drizzle-orm";
import type { Basket, Card, RecipeTag } from "../../shared/model.ts";
import { ApiError } from "../cookbook.ts";

export type Database = PgDatabase<PgQueryResultHKT>;
const legacy = pgSchema("meal_buddy");
type Bodies = { recipes: Card; baskets: Basket; tags: RecipeTag };
type Kind = keyof Bodies;
type Documents = { [K in Kind]: Omit<Bodies[K], "id"> };
export const records = legacy.table("items", {
  id: uuid().defaultRandom().primaryKey(),
  space: uuid().notNull(),
  kind: text().$type<Kind>().notNull(),
  revision: bigint({ mode: "number" }).notNull(),
  created: bigint({ mode: "number" }).generatedAlwaysAsIdentity(),
  body: jsonb().$type<
    Omit<Card, "id"> | Omit<Basket, "id"> | Omit<RecipeTag, "id">
  >(),
});
export function conflict(message: string): never {
  throw new ApiError(409, "P0001", message);
}

// Lock the caller's membership before the shared space, like the compatibility
// procedures. Never accept the expected space header as proof of membership.
export async function lockedBook(tx: Database, user: string, expected: string) {
  await tx.execute(
    sql`select id from meal_buddy.profiles where id=${user} for update`,
  );
  const [member] = await tx
    .select({ space: sql<string>`p.space`, email: sql<string>`a.email` })
    .from(sql`meal_buddy.profiles p join auth.users a on a.id=p.id`)
    .where(sql`p.id=${user}`);
  if (!member || member.space !== expected)
    conflict("Espace modifié. Actualisez la page.");
  const space = member.space;
  const [current] = await tx
    .select({
      revision: sql<number>`revision+1`.mapWith(Number),
      history: sql<string[]>`shopping_history`,
    })
    .from(sql`meal_buddy.spaces`)
    .where(sql`id=${space}`)
    .for("update");
  const { revision } = current;
  const inSpace = eq(records.space, space);
  async function get<K extends Kind>(kind: K, id: string): Promise<Bodies[K]> {
    const [row] = await tx
      .select({ body: records.body })
      .from(records)
      .where(and(inSpace, eq(records.kind, kind), eq(records.id, id)));
    if (!row?.body) conflict("Élément introuvable.");
    return { ...row.body, id } as Bodies[K];
  }
  async function put<K extends Kind>(
    kind: K,
    id: string | undefined,
    body: Documents[K] | null,
  ) {
    if (!id) {
      const [row] = await tx
        .insert(records)
        .values({ space, kind, revision, body })
        .returning({ id: records.id });
      return row.id;
    }
    const [updated] = await tx
      .update(records)
      .set({ body, revision })
      .where(
        and(
          inSpace,
          eq(records.kind, kind),
          eq(records.id, id),
          sql`body is not null`,
        ),
      )
      .returning({ id: records.id });
    if (!updated) conflict("Élément introuvable.");
    return id;
  }
  async function publish() {
    await tx.execute(
      sql`update meal_buddy.spaces set revision=${revision},shopping_history=array(select jsonb_array_elements_text(${JSON.stringify(current.history)}::jsonb)) where id=${space}`,
    );
    await tx.execute(
      sql`update public.meal_signals set stamp=gen_random_uuid() where user_id in (select id from meal_buddy.profiles where space=${space})`,
    );
    const [signal] = await tx
      .select({ stamp: sql<string>`stamp` })
      .from(sql`public.meal_signals`)
      .where(sql`user_id=${user}`);
    return signal.stamp;
  }
  return { get, put, publish, current, member, tx, inSpace, space, revision };
}
export type Book = Awaited<ReturnType<typeof lockedBook>>;

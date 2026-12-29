import { and, eq, gt, isNotNull, sql } from "drizzle-orm";
import type { Change, Snapshot } from "../../shared/api.ts";
import { records, type Database } from "./records.ts";
import { ingredients } from "./schema.ts";
import { ApiError } from "../cookbook.ts";

// Called in a repeatable-read transaction so the revision, rows and signal agree.
export async function readBook(
  tx: Database,
  user: string,
  known: string | null,
  since: number,
): Promise<Snapshot> {
  const [profile] = await tx
    .select({
      space: sql<string>`s.id`,
      revision: sql<number>`s.revision`.mapWith(Number),
      family: sql<string>`s.family`,
      shoppingHistory: sql<string[]>`s.shopping_history`,
      stamp: sql<string>`signal.stamp`,
      name: sql<string>`p.name`,
      email: sql<string>`u.email`,
      canInvite: sql<boolean>`u.email_confirmed_at is not null and exists(select from meal_buddy.user_permissions g where g.profile_no=p.profile_no and g.permission='invite_users')`,
    })
    .from(
      sql`meal_buddy.profiles p join auth.users u on u.id=p.id join meal_buddy.spaces s on s.id=p.space join public.meal_signals signal on signal.user_id=p.id`,
    )
    .where(sql`p.id=${user}`);
  if (!profile) throw new ApiError(403, "NO_BOOK", "Carnet inaccessible.");
  const { space } = profile;
  const owner = user === space;
  const members = await tx
    .select({
      id: sql<string>`p.id`,
      key: sql<string>`p.profile_no::text`,
      label: sql<string>`p.name || ' · ' || u.email`,
    })
    .from(sql`meal_buddy.profiles p join auth.users u on u.id=p.id`)
    .where(sql`p.space=${space}`)
    .orderBy(sql`p.name`);
  const others = members.filter((m) => m.id !== user);
  const memberKeys =
    owner && profile.family && others.length
      ? Object.fromEntries(others.map((m) => [m.label, m.key]))
      : null;
  const rows = await tx
    .select({
      id: records.id,
      kind: records.kind,
      created: records.created,
      body: records.body,
    })
    .from(records)
    .where(
      and(
        eq(records.space, space),
        known === space ? gt(records.revision, since) : isNotNull(records.body),
      ),
    )
    .orderBy(records.created);
  const changes = rows as Change[];
  for (const row of changes) {
    if (row.kind === "recipes" && row.body) {
      row.body.isFavorite = row.body.fans?.includes(profile.email) ?? false;
      delete row.body.fans;
    }
  }
  const history = await tx
    .select({ name: ingredients.name })
    .from(ingredients)
    .where(eq(ingredients.space, space));
  return {
    ...profile,
    owner,
    members: members.map((m) => m.label),
    memberKeys,
    changes,
    ingredientHistory: history.map((i) => i.name),
  };
}

import { type Db, one, sql, ensure } from "./sql.ts";
const tables = [
  "users",
  "user_identities",
  "members",
  "books",
  "permissions",
  "invitations",
  "changes",
  "recipes",
  "ingredients",
  "lines",
  "recipe_tags",
  "tags",
  "steps",
  "media",
  "photos",
  "favorites",
  "baskets",
  "meals",
  "shopping",
  "history",
  "mapping",
];
const legacy = [
  "profiles",
  "spaces",
  "signup_invitations",
  "invites",
  "items",
  "user_permissions",
];
// Keep only hashes on the restricted clone. The report never contains individual rows.
export async function checkpoint(db: Db, save: boolean, corrected: boolean) {
  if (save) await db.execute(sql`delete from fingerprints`);
  const sources = corrected ? [...legacy, "favorites"] : legacy;
  for (const [schema, names] of [
    ["meal_buddy", sources],
    ["meal_buddy_next", tables],
  ] as const) {
    for (const name of names) {
      const relation = sql`${sql.identifier(schema)}.${sql.identifier(name)}`;
      // The manifest comparison populates this column after the content copy.
      const data =
        name === "media" ? sql`to_jsonb(t)-'sha256'` : sql`to_jsonb(t)`;
      const { hash } = await one(
        db,
        sql`select encode(sha256(convert_to(coalesce(string_agg(v,chr(10) order by v collate "C"),''),'UTF8')),'hex') hash from (select (${data})::text v from ${relation} t) q`,
      );
      const key = schema + "." + name;
      if (save)
        await db.execute(sql`insert into fingerprints values(${key},${hash})`);
      else
        ensure(
          (await one(db, sql`select hash from fingerprints where name=${key}`))
            .hash === hash,
          "Données modifiées après la reprise.",
          409,
        );
    }
  }
}

import { checkpoint } from "./checkpoint.ts";
import { readFile } from "node:fs/promises";
import { v7, sql, rows, one, ensure, digest, type Db } from "./sql.ts";
import { insertBasket } from "../../../server/domains/baskets/basket.repository.ts";
import { insertRecipe } from "../../../server/domains/recipes/recipe.repository.ts";
import { insertTag } from "../../../server/domains/tags/tag.repository.ts";
import {
  recipePhotos,
  shopping,
  type Basket,
  type Card,
  type RecipeTag,
} from "../../../shared/model.ts";
import { joinSteps, splitSteps } from "../../../shared/steps.ts";
import { deepStrictEqual } from "node:assert";
export async function inspect(db: Db) {
  const { manager, personal, favorites, items } = await one(
    db,
    sql`select
 exists(select from information_schema.columns where table_schema='meal_buddy' and table_name='spaces' and column_name='manager_id') manager,
 exists(select from information_schema.columns where table_schema='meal_buddy' and table_name='profiles' and column_name='personal_space') personal,
 to_regclass('meal_buddy.favorites') is not null favorites,to_regclass('meal_buddy.items') is not null items`,
  );
  ensure(
    items && manager === personal && personal === favorites,
    "Variante V1 inconnue",
  );
  return manager ? "ownership" : "classic";
}
export async function selectNext(db: Db) {
  await db.execute(sql`set local search_path=meal_buddy_next,pg_catalog`);
  await db.execute(sql`select pg_advisory_xact_lock(760224)`);
}
export async function prepare(db: Db) {
  await selectNext(db);
  await db.execute(sql`create schema meal_buddy_next`);
  await db.execute(sql`revoke all on schema meal_buddy_next from public`);
  const baseline = new URL(
    "../../../server/database/migrations/0000_baseline.sql",
    import.meta.url,
  );
  const script = await readFile(baseline, "utf8");
  for (const statement of script.split("--> statement-breakpoint")) {
    if (statement.trim()) await db.execute(sql.raw(statement));
  }
  await db.execute(sql`insert into deployment(generation) values(${v7()})`);
}
type Source = { id: string; space: string; created: string } & (
  | { kind: "recipes"; body: Card | null }
  | { kind: "baskets"; body: Basket | null }
  | { kind: "tags"; body: RecipeTag | null }
);
export async function migrate(db: Db) {
  const variant = await inspect(db);
  await selectNext(db);
  await one(
    db,
    sql`select generation from deployment where not opened and first_write is null for update`,
  );
  if (
    (
      await one(
        db,
        sql`select to_regclass('meal_buddy_next.rehearsal_freeze') f`,
      )
    ).f
  )
    await db.execute(
      sql`update rehearsal_freeze set imported=true,verified=false`,
    );
  // Target only. Replacement, audit and correspondence updates commit together.
  await db.execute(sql`truncate users,books cascade`);
  const map = new Map<string, string>();
  for (const x of await rows(db, sql`select * from mapping where source='v1'`))
    map.set(x.kind + ":" + x.legacy, x.target);
  async function id(kind: string, legacy: string) {
    ensure(legacy, "Clé source manquante");
    const key = kind + ":" + legacy;
    const existing = map.get(key);
    if (existing) return existing;
    const target = v7();
    await db.execute(
      sql`insert into mapping values('v1',${kind},${legacy},${target})`,
    );
    map.set(key, target);
    return target;
  }
  const corrected = variant === "ownership";
  const profiles = await rows<{
    id: string;
    name: string;
    email: string;
    space: string;
    profile_no: string;
    personal: string;
    confirmed: boolean;
  }>(
    db,
    sql`select p.id,p.name,p.space,p.profile_no::text,u.email,u.email_confirmed_at is not null confirmed,${corrected ? sql`p.personal_space` : sql`p.id`} personal from meal_buddy.profiles p full join auth.users u on u.id=p.id order by p.profile_no`,
  );
  const books = await rows<{
    id: string;
    family: string;
    manager: string;
    shopping_history: string[];
  }>(
    db,
    sql`select *,${corrected ? sql`manager_id` : sql`id`} manager from meal_buddy.spaces order by id`,
  );
  const person = (value: string) => id("user", value),
    book = (value: string) => id("book", value);
  async function byNumber(n: string) {
    const p = profiles.find((x) => x.profile_no === n);
    ensure(p, "Émetteur ou permission orphelin");
    return person(p.id);
  }
  for (const p of profiles) {
    ensure(p.email && p.id, "Compte sans profil ou sans adresse");
    const u = await person(p.id);
    await db.execute(
      sql`insert into users values(${u},${p.name},${p.email},${p.confirmed})`,
    );
    await db.execute(
      sql`insert into user_identities values('supabase',${p.id},${u})`,
    );
  }
  for (const s of books)
    await db.execute(
      sql`insert into books values(${await book(s.id)},${s.family},${await person(s.manager)},1,${v7()})`,
    );
  for (const p of profiles) {
    const family = books.find((s) => s.id === p.space)?.family;
    const personal =
      p.personal === p.space && family
        ? await id("personal", p.id)
        : await book(p.personal);
    const u = await person(p.id);
    if (personal !== (await book(p.personal)))
      await db.execute(
        sql`insert into books values(${personal},'',${u},0,${v7()})`,
      );
    await db.execute(
      sql`insert into members values(${personal},${u},true,${!family})`,
    );
    if (family)
      await db.execute(
        sql`insert into members values(${await book(p.space)},${u},false,true)`,
      );
    else ensure(p.personal === p.space, "Adhésion inconnue");
  }
  for (const p of await rows(
    db,
    sql`select profile_no::text,permission from meal_buddy.user_permissions`,
  ))
    await db.execute(
      sql`insert into permissions values(${await byNumber(p.profile_no)},${p.permission})`,
    );
  await db.execute(
    sql`insert into invitations(digest,expires,allows_signup,legacy) select encode(token_hash,'hex'),expires_at,true,true from meal_buddy.signup_invitations`,
  );
  for (const i of await rows<{
    code: string;
    space: string;
    issuer_no: string;
    reserved_by: string | null;
    email: string | null;
    allows_signup: boolean;
    expires: string;
  }>(
    db,
    sql`select code,space,issuer_no::text,reserved_by,email,allows_signup,expires::text from meal_buddy.invites`,
  )) {
    await db.execute(
      sql`insert into invitations values(${digest(i.code)},${await book(i.space)},${await byNumber(i.issuer_no)},${i.expires},${i.reserved_by ? await person(i.reserved_by) : null},${i.allows_signup},${i.email},true)`,
    );
  }
  const items = await rows<Source>(
    db,
    sql`select id,space,kind,body,created from meal_buddy.items order by created`,
  );
  const report = [];
  for (const s of books) {
    const b = await book(s.id),
      entries = items.filter((i) => i.space === s.id);
    const cards: Card[] = [],
      baskets: Basket[] = [];
    for (const [pos, name] of s.shopping_history.entries())
      await db.execute(sql`insert into history values(${b},${pos},${name})`);
    for (const item of entries) {
      const target = await id(item.kind, item.id);
      await db.execute(
        sql`insert into changes values(${b},${item.kind},${target},${item.created},1,${!item.body})`,
      );
      if (item.kind === "tags" && item.body)
        await insertTag(db, b, { ...item.body, id: target });
    }
    for (const item of entries) {
      if (item.kind !== "recipes" || !item.body) continue;
      const r = item.body,
        target = await id("recipes", item.id);
      const card = {
        ...r,
        id: target,
        tagIds: await Promise.all((r.tagIds ?? []).map((t) => id("tags", t))),
        extraImages: r.extraImages ?? [],
        steps: joinSteps(splitSteps(r.steps)),
      };
      delete card.fans;
      cards.push(card);
      for (const path of recipePhotos(r)) {
        ensure(
          path.startsWith(s.id + "/") &&
            /^[a-f0-9-]{36}\/[a-f0-9-]{36}\.webp$/.test(path),
          "Objet externe ou hors carnet",
        );
        await db.execute(
          sql`insert into media values(${b},${await id("media", path)},${path},null)`,
        );
      }
      await insertRecipe(db, b, target, card, (k) =>
        id("ingredient", s.id + ":" + k),
      );
      if (!corrected)
        for (const email of r.fans ?? []) {
          const matching = profiles.filter(
            (p) =>
              [p.personal, p.space].includes(s.id) &&
              p.email.toLowerCase() === email.toLowerCase(),
          );
          ensure(matching.length === 1, "Favori ambigu ou introuvable");
          await db.execute(
            sql`insert into favorites values(${b},${await person(matching[0].id)},${target})`,
          );
        }
    }
    for (const item of entries) {
      if (item.kind !== "baskets" || !item.body) continue;
      const x = item.body;
      const basket = {
        ...x,
        id: await id("baskets", item.id),
        manualItems: x.manualItems ?? [],
        shoppingOrder: x.shoppingOrder ?? [],
        meals: await Promise.all(
          x.meals.map(async (m) => ({
            ...m,
            id: await id("meal", m.id),
            recipeId: await id("recipes", m.recipeId),
          })),
        ),
      };
      await insertBasket(db, b, basket);
      baskets.push(basket);
    }
    const restored = await rows<{ id: string; data: Card }>(
      db,
      sql`select * from recipe_view where book=${b}`,
    );
    const recipes = restored.map((r) => ({ ...r.data, id: r.id }));
    for (const card of cards)
      deepStrictEqual(
        recipes.find((r) => r.id === card.id),
        card,
      );
    for (const x of baskets) {
      const { data } = await one<{ data: Basket }>(
        db,
        sql`select data from basket_view where id=${x.id}`,
      );
      deepStrictEqual({ ...data, id: x.id }, x);
      deepStrictEqual(
        shopping({ ...data, id: x.id }, recipes),
        shopping(x, cards),
      );
    }
    report.push({
      family: !!s.family,
      recipes: cards.length,
      baskets: baskets.length,
      photos: cards.flatMap(recipePhotos).length,
      lines: cards.flatMap((r) => r.ingredients).length,
      deleted: entries.filter((e) => !e.body).length,
    });
  }
  if (corrected)
    for (const f of await rows(
      db,
      sql`select user_id,recipe_id from meal_buddy.favorites`,
    )) {
      const item = items.find(
        (i) => i.id === f.recipe_id && i.kind === "recipes" && i.body,
      );
      ensure(item, "Favori orphelin");
      await db.execute(
        sql`insert into favorites values(${await book(item.space)},${await person(f.user_id)},${await id("recipes", item.id)})`,
      );
    }
  ensure(
    items.every((i) => books.some((s) => s.id === i.space)),
    "Carnet absent",
  );
  await db.execute(
    sql`select setval(pg_get_serial_sequence('changes','created'),coalesce(max(created),0)+1,false) from changes`,
  );
  await db.execute(sql`set constraints all immediate`);
  await checkpoint(db, true, corrected);
  return {
    variant,
    accounts: profiles.length,
    pending: profiles.filter((p) => !p.confirmed).length,
    books: report,
  };
}

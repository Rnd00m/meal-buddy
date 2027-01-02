import { sql, one, rows, ensure, type Db } from "./sql.ts";
import { checkpoint } from "./checkpoint.ts";
import { inspect, selectNext } from "./import.ts";
// This controller intentionally only supports the disposable rehearsal database.
// A database lock cannot stop Auth, Storage, Vercel functions or another client.
export async function freeze(db: Db) {
  await selectNext(db);
  await db.execute(
    sql`lock table meal_buddy.items,meal_buddy.spaces,meal_buddy.profiles in access exclusive mode`,
  );
  await db.execute(
    sql`create table rehearsal_freeze(singleton boolean primary key default true,imported boolean default false,verified boolean default false)`,
  );
  await db.execute(sql`insert into rehearsal_freeze default values`);
  await db.execute(
    sql.raw(
      "create function block_legacy() returns trigger language plpgsql as $$begin raise exception 'Maintenance';end$$",
    ),
  );
  for (const name of ["auth.users", "storage.objects"]) {
    const table = sql.raw(name);
    await db.execute(
      sql`create trigger block_rehearsal before insert or update or delete or truncate on ${table} for each statement execute function meal_buddy_next.block_legacy()`,
    );
  }
  const tables = await rows(
    db,
    sql`select tablename from pg_tables where schemaname='meal_buddy'`,
  );
  for (const t of tables)
    await db.execute(
      sql`create trigger block_rehearsal before insert or update or delete or truncate on meal_buddy.${sql.identifier(t.tablename)} for each statement execute function meal_buddy_next.block_legacy()`,
    );
}
export async function verify(db: Db) {
  await selectNext(db);
  await checkpoint(db, false, (await inspect(db)) === "ownership");
  const report = await rows(
    db,
    sql`select row_number() over(order by b.id) n,
 (select count(*) from recipes where book=b.id) recipes,(select count(*) from baskets where book=b.id) baskets,(select count(*) from photos where book=b.id) photos,(select count(*) from lines where book=b.id) lines,
 (select count(*) from favorites where book=b.id) favorites,(select count(*) from members where book=b.id and active) active from books b order by b.id`,
  );
  const invalid = await rows(
    db,
    sql`select from media where sha256 is null union all
 select from users u where (select count(*) from members where person=u.id and active)<>1 union all
 select from meal_buddy.items i left join mapping m on m.source='v1' and m.kind=i.kind and m.legacy=i.id::text left join changes c on c.id=m.target where c.id is null or c.deleted<>(i.body is null)`,
  );
  ensure(!invalid.length, "Rapprochement incomplet");
  if (
    (
      await one(
        db,
        sql`select to_regclass('meal_buddy_next.rehearsal_freeze') f`,
      )
    ).f
  )
    await one(
      db,
      sql`update rehearsal_freeze set verified=true where imported returning singleton`,
    );
  return report;
}
export async function cutover(db: Db) {
  await selectNext(db);
  await one(db, sql`select from rehearsal_freeze where imported and verified`);
  await verify(db);
  await one(
    db,
    sql`select from deployment where not opened and first_write is null for update`,
  );
  await db.execute(sql`alter schema meal_buddy rename to meal_buddy_legacy`);
  await db.execute(sql`alter schema meal_buddy_next rename to meal_buddy`);
}
export async function rollback(db: Db) {
  await db.execute(sql`select pg_advisory_xact_lock(760224)`);
  await one(
    db,
    sql`select from meal_buddy.deployment where first_write is null for update`,
  );
  await db.execute(sql`update meal_buddy.deployment set opened=false`);
  await db.execute(sql`alter schema meal_buddy rename to meal_buddy_next`);
  await db.execute(sql`alter schema meal_buddy_legacy rename to meal_buddy`);
  const tables = await rows(
    db,
    sql`select tablename from pg_tables where schemaname='meal_buddy'`,
  );
  for (const t of tables)
    await db.execute(
      sql`drop trigger block_rehearsal on meal_buddy.${sql.identifier(t.tablename)}`,
    );
  for (const name of ["auth.users", "storage.objects"])
    await db.execute(sql`drop trigger block_rehearsal on ${sql.raw(name)}`);
  await db.execute(sql`drop function meal_buddy_next.block_legacy()`);
  await db.execute(sql`drop table meal_buddy_next.rehearsal_freeze`);
}

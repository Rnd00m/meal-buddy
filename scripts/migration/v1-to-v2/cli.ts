import { readFile } from "node:fs/promises";
import { compareMedia } from "./media.ts";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { inspect, migrate, prepare, selectNext } from "./import.ts";
import { freeze, verify, cutover, rollback } from "./rehearsal.ts";
import { objects } from "../../../server/adapters/storage.ts";
import { sql, one, rows, ensure } from "./sql.ts";
const [command, flag, target, ...options] = process.argv.slice(2);
const url = process.env.MIGRATION_DATABASE_URL;
if (
  !url ||
  url === process.env.DATABASE_URL ||
  flag !== "--env" ||
  target !== "rehearsal" ||
  !["localhost", "127.0.0.1"].includes(new URL(url).hostname) ||
  new URL(url).pathname !== "/meal_buddy_rehearsal"
)
  throw Error("Cible locale de répétition obligatoire.");
const pool = new Pool({ connectionString: url, max: 1 });
const dryRun = options.includes("--dry-run");
const started = Date.now();
try {
  const report = await drizzle(pool).transaction(
    async (db) => {
      await one(
        db,
        sql`select from pg_database where datname=current_database() and datname='meal_buddy_rehearsal' and shobj_description(oid,'pg_database')='meal-buddy:disposable:v2'`,
      );
      await db.execute(sql`select pg_advisory_xact_lock(760224)`);
      switch (command) {
        case "inspect":
        case "verify-legacy":
          return {
            variant: await inspect(db),
            counts: await rows(
              db,
              sql`select kind,count(*) filter(where body is not null) live,count(*) filter(where body is null) deleted from meal_buddy.items group by kind`,
            ),
          };
        case "prepare":
          await inspect(db);
          return prepare(db);
        case "import": {
          if (dryRun)
            return {
              variant: await inspect(db),
              summary: await rows(
                db,
                sql`select count(*) items,count(*) filter(where body is null) deleted from meal_buddy.items`,
              ),
            };
          return migrate(db);
        }
        case "media": {
          await selectNext(db);
          if (!(await rows(db, sql`select from media limit 1`)).length)
            return compareMedia(
              db,
              {
                get: async () => {
                  throw Error();
                },
              },
              [],
            );
          const endpoint = new URL(process.env.S3_ENDPOINT ?? "");
          ensure(["localhost", "127.0.0.1"].includes(endpoint.hostname));
          ensure(process.env.MEDIA_MANIFEST);
          return compareMedia(
            db,
            objects(),
            JSON.parse(await readFile(process.env.MEDIA_MANIFEST, "utf8")),
          );
        }
        case "freeze":
          return freeze(db);
        case "verify":
          return verify(db);
        case "cutover":
          return cutover(db);
        case "smoke":
          ensure(options.includes("--read-only"));
          return one(
            db,
            sql`select count(*) recipes from meal_buddy.recipe_view`,
          );
        case "open":
          return one(
            db,
            sql`update meal_buddy.deployment set opened=true returning opened`,
          );
        case "rollback":
          ensure(options.includes("--before-writes"));
          return rollback(db);
        default:
          throw Error();
      }
    },
    {
      isolationLevel: "repeatable read",
      accessMode:
        dryRun || ["inspect", "smoke", "verify-legacy"].includes(command)
          ? "read only"
          : "read write",
    },
  );
  console.info(JSON.stringify({ command, ms: Date.now() - started, report }));
} catch {
  console.error(
    "Contrôle V2 en échec. Transaction annulée. Bascule interdite.",
  );
  process.exitCode = 1;
} finally {
  await pool.end();
}

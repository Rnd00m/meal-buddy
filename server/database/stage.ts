import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { projectSpace } from "./project.ts";

const connectionString = process.env.STAGING_DATABASE_URL;
if (!connectionString || connectionString === process.env.DATABASE_URL)
  throw Error("Utilisez une copie isolée via STAGING_DATABASE_URL.");
const pool = new Pool({ connectionString, max: 1 });
try {
  const target = drizzle(pool);
  await migrate(target, {
    migrationsFolder: "migrations",
    migrationsSchema: "cookbook_migrations",
  });
  const { rows } = await pool.query<{ id: string }>(
    "select id from meal_buddy.spaces order by id",
  );
  for (const { id } of rows)
    console.info(await target.transaction((tx) => projectSpace(tx, id)));
} finally {
  await pool.end();
}

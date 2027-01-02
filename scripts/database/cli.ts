import { databaseConfigured } from "../../server/database/config.ts";
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { migrationConfig, initialize, bootstrap } from "./setup.ts";
import { confirmedAccount } from "./supabase.ts";
import { ensure, Fault } from "../../server/errors.ts";
import { examples } from "../../server/seed.ts";
import { getCurrentActor } from "../../server/domains/authorization/actor.ts";
import { createRecipe } from "../../server/domains/recipes/recipe.service.ts";
import { listRecipes } from "../../server/domains/recipes/recipe.repository.ts";
import { UserRole } from "../../shared/enums/user-role.enum.ts";

async function run() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const connectionString =
    process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
  ensure(
    databaseConfigured(connectionString),
    "Renseignez MIGRATION_DATABASE_URL ou DATABASE_URL.",
  );
  const {
    positionals: [command],
    values: { email },
  } = parseArgs({
    allowPositionals: true,
    options: { email: { type: "string" } },
  });
  const pool = new Pool({
    connectionString,
    max: 1,
    connectionTimeoutMillis: 10000,
  });
  try {
    const db = drizzle(pool);
    if (command === "migrate") {
      await migrate(db, migrationConfig);
      await initialize(db);
      console.info("Schéma meal_buddy à jour.");
      return;
    }
    ensure(
      email,
      "Indiquez le compte confirmé avec --email adresse@exemple.fr",
    );
    await db.transaction(async (tx) => {
      const account = await confirmedAccount(tx, email);
      if (command === "bootstrap") {
        await bootstrap(tx, account);
        return;
      }
      ensure(command === "seed");
      const actor = await getCurrentActor(tx, account.subject);
      ensure(
        actor.role === UserRole.ADMIN && !actor.family,
        "Utilisez un carnet personnel administrateur.",
      );
      const titles = new Set(
        (await listRecipes(tx, actor)).map((r) => r.title),
      );
      for (const recipe of examples) {
        if (!titles.has(recipe.title))
          await createRecipe(tx, actor, { ...recipe, image: "" });
      }
    });
    console.info(
      command === "bootstrap"
        ? "Administrateur initialisé."
        : "Exemples ajoutés.",
    );
  } finally {
    await pool.end();
  }
}
run().catch((error) => {
  const cause = error.cause ?? error;
  console.error(
    error instanceof Fault
      ? error.message
      : "Échec de la commande de base de données (" +
          (cause.code ?? "connexion ou configuration") +
          ").",
  );
  process.exitCode = 1;
});

import { and, eq } from "drizzle-orm";
import type { Db } from "../../database/client.ts";
import { recipeView, shares, imports } from "../../database/schema/index.ts";
import { required } from "../../errors.ts";

export async function deleteShare(db: Db, book: string, recipe: string) {
  await db
    .delete(shares)
    .where(and(eq(shares.book, book), eq(shares.recipe, recipe)));
}

export async function insertShare(
  db: Db,
  book: string,
  recipe: string,
  issuer: string,
  digest: string,
) {
  await db.insert(shares).values({ book, recipe, issuer, digest });
}

export async function getSharedRecipe(db: Db, digest: string) {
  const row = required(
    await db
      .select({ data: recipeView.data })
      .from(shares)
      .innerJoin(
        recipeView,
        and(eq(recipeView.id, shares.recipe), eq(recipeView.book, shares.book)),
      )
      .where(eq(shares.digest, digest)),
  );
  return row.data;
}

export async function lockShare(db: Db, digest: string) {
  const row = required(
    await db
      .select({ book: shares.book })
      .from(shares)
      .where(eq(shares.digest, digest))
      .for("share"),
  );
  return row.book;
}

export async function findImport(db: Db, book: string, digest: string) {
  const [match] = await db
    .select({ id: imports.recipe })
    .from(imports)
    .where(and(eq(imports.book, book), eq(imports.digest, digest)));
  return match;
}

export async function insertImport(
  db: Db,
  book: string,
  digest: string,
  recipe: string,
) {
  await db.insert(imports).values({ digest, book, recipe });
}

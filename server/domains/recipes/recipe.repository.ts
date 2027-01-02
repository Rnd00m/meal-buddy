import { and, desc, eq, inArray } from "drizzle-orm";
import type { Db } from "../../database/client.ts";
import {
  recipes,
  steps,
  lines,
  recipeTags,
  photos,
  media,
  recipeView,
  favorites,
  changes,
} from "../../database/schema/index.ts";
import { recipePhotos, type Recipe, type Card } from "../../../shared/model.ts";
import { splitSteps } from "../../../shared/steps.ts";
import { required, ensure } from "../../errors.ts";
import { insertIngredientLines } from "../ingredients/ingredient.repository.ts";
import type { Actor } from "../authorization/actor.ts";

export async function listRecipes(
  db: Db,
  actor: Actor,
  { id, ingredientId }: { id?: string; ingredientId?: string } = {},
): Promise<Card[]> {
  const rows = await db
    .select({
      id: recipeView.id,
      data: recipeView.data,
      favorite: favorites.person,
    })
    .from(recipeView)
    .innerJoin(
      changes,
      and(eq(changes.book, recipeView.book), eq(changes.id, recipeView.id)),
    )
    .leftJoin(
      favorites,
      and(
        eq(favorites.recipe, recipeView.id),
        eq(favorites.person, actor.person),
      ),
    )
    .where(
      and(
        eq(recipeView.book, actor.space),
        eq(changes.deleted, false),
        id ? eq(recipeView.id, id) : undefined,
        ingredientId
          ? inArray(
              recipeView.id,
              db
                .select({ id: lines.recipe })
                .from(lines)
                .where(
                  and(
                    eq(lines.book, actor.space),
                    eq(lines.ingredient, ingredientId),
                  ),
                ),
            )
          : undefined,
      ),
    )
    .orderBy(desc(changes.created));
  return rows.map((r) => ({ ...r.data, id: r.id, isFavorite: !!r.favorite }));
}
export async function getRecipe(db: Db, actor: Actor, id: string) {
  return required(await listRecipes(db, actor, { id }));
}
export async function toggleFavorite(db: Db, actor: Actor, recipe: string) {
  const { space: book, person } = actor;
  const deleted = await db
    .delete(favorites)
    .where(
      and(
        eq(favorites.book, book),
        eq(favorites.person, person),
        eq(favorites.recipe, recipe),
      ),
    )
    .returning({ id: favorites.recipe });
  if (!deleted.length)
    await db.insert(favorites).values({ book, person, recipe });
}

function recipeFields(recipe: Recipe) {
  return {
    title: recipe.title,
    category: recipe.category,
    servings: recipe.servings,
    minutes: recipe.minutes,
    prep: recipe.prepMinutes ?? null,
    cook: recipe.cookMinutes ?? null,
    description: recipe.description ?? null,
    html: recipe.descriptionHtml ?? null,
  };
}

function inBook(book: string, id: string) {
  return and(eq(recipes.book, book), eq(recipes.id, id));
}

export async function requireRecipe(db: Db, book: string, id: string) {
  required(
    await db.select({ id: recipes.id }).from(recipes).where(inBook(book, id)),
  );
}

export async function insertRecipe(
  db: Db,
  book: string,
  id: string,
  recipe: Recipe,
  origin: Pick<
    typeof recipes.$inferInsert,
    "createdBy" | "sourceUrl" | "sourceType"
  >,
) {
  const inserted = await db
    .insert(recipes)
    .values({ book, id, ...origin, ...recipeFields(recipe) })
    .onConflictDoNothing({ target: [recipes.book, recipes.sourceUrl] })
    .returning({ id: recipes.id });
  ensure(inserted.length, "Cette URL a déjà été importée dans ce carnet.", 409);
  await insertContents(db, book, id, recipe);
}

export async function updateRecipe(
  db: Db,
  book: string,
  id: string,
  recipe: Recipe,
) {
  required(
    await db
      .update(recipes)
      .set(recipeFields(recipe))
      .where(inBook(book, id))
      .returning({ id: recipes.id }),
  );
  await db.delete(lines).where(and(eq(lines.recipe, id), eq(lines.book, book)));
  await db.delete(steps).where(eq(steps.recipe, id));
  await clearTags(db, book, id);
  await clearPhotos(db, book, id);
  await insertContents(db, book, id, recipe);
}

export async function deleteRecipe(db: Db, book: string, id: string) {
  required(
    await db
      .delete(recipes)
      .where(inBook(book, id))
      .returning({ id: recipes.id }),
  );
}

async function insertContents(
  db: Db,
  book: string,
  id: string,
  recipe: Recipe,
) {
  await insertIngredientLines(db, book, id, recipe.ingredients);
  const instructions = splitSteps(recipe.steps).map((body, position) => ({
    recipe: id,
    position,
    body,
  }));
  if (instructions.length) await db.insert(steps).values(instructions);
  await insertTags(db, book, id, recipe.tagIds ?? []);
  await insertPhotos(db, book, id, recipePhotos(recipe));
}

function clearTags(db: Db, book: string, id: string) {
  return db
    .delete(recipeTags)
    .where(and(eq(recipeTags.book, book), eq(recipeTags.recipe, id)));
}

async function insertTags(db: Db, book: string, id: string, tagIds: string[]) {
  if (tagIds.length)
    await db
      .insert(recipeTags)
      .values(
        tagIds.map((tag, position) => ({ book, recipe: id, tag, position })),
      );
}

export async function replaceTags(
  db: Db,
  book: string,
  id: string,
  tagIds: string[],
) {
  await clearTags(db, book, id);
  await insertTags(db, book, id, tagIds);
}

function clearPhotos(db: Db, book: string, id: string) {
  return db
    .delete(photos)
    .where(and(eq(photos.book, book), eq(photos.recipe, id)));
}

export async function replacePhotos(
  db: Db,
  book: string,
  id: string,
  paths: string[],
) {
  await clearPhotos(db, book, id);
  await insertPhotos(db, book, id, paths);
}

async function insertPhotos(db: Db, book: string, id: string, paths: string[]) {
  if (!paths.length) return;
  const files = await db
    .select({ id: media.id, key: media.objectKey })
    .from(media)
    .where(and(eq(media.book, book), inArray(media.objectKey, paths)));
  await db.insert(photos).values(
    paths.map((path, position) => {
      const file = files.find((f) => f.key === path);
      ensure(file, "Photo introuvable.", 404);
      return { book, recipe: id, media: file.id, position };
    }),
  );
}

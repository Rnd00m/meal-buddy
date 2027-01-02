import { RecipeSource } from "../../../shared/enums/recipe-source.enum.ts";
import { normalizeSourceUrl } from "../../../shared/source-url.ts";
import sanitize from "sanitize-html";
import { recipePhotos, maxPhotos, type Recipe } from "../../../shared/model.ts";
import { maxRecipeTags } from "../../../shared/schemas/recipe.schema.ts";
import type { Db } from "../../database/client.ts";
import { ensure } from "../../errors.ts";
import { v7 } from "../../ids.ts";
import { invalidateRecipeBaskets } from "../baskets/basket.service.ts";
import { schedule } from "../media/cleanup.ts";
import { touch } from "../sync/snapshot.ts";
import type { Actor } from "../authorization/actor.ts";
import * as recipeRepository from "./recipe.repository.ts";

export function createRecipe(db: Db, actor: Actor, recipe: Recipe) {
  if (recipe.sourceUrl)
    return saveNewRecipe(
      db,
      actor,
      recipe,
      RecipeSource.URL,
      normalizeSourceUrl(recipe.sourceUrl),
    );
  const sourceType =
    recipe.sourceType === RecipeSource.OCR
      ? RecipeSource.OCR
      : RecipeSource.MANUAL;
  return saveNewRecipe(db, actor, recipe, sourceType);
}
export function createSharedRecipe(db: Db, actor: Actor, recipe: Recipe) {
  return saveNewRecipe(db, actor, recipe, RecipeSource.SHARE);
}
async function saveNewRecipe(
  db: Db,
  actor: Actor,
  recipe: Recipe,
  sourceType: RecipeSource,
  sourceUrl: string | null = null,
) {
  const id = v7();
  await recipeRepository.insertRecipe(
    db,
    actor.space,
    id,
    sanitizeDescription(recipe),
    { createdBy: actor.person, sourceUrl, sourceType },
  );
  const stamp = await touch(db, actor.space, "recipes", id);
  return { id, stamp, removedPhotos: [] };
}

export async function updateRecipe(
  db: Db,
  actor: Actor,
  id: string,
  recipe: Recipe,
) {
  const previous = await recipeRepository.getRecipe(db, actor, id);
  await recipeRepository.updateRecipe(
    db,
    actor.space,
    id,
    sanitizeDescription(recipe),
  );
  await invalidateRecipeBaskets(db, actor.space, id);
  const removedPhotos = await queueUnusedPhotos(
    db,
    actor.space,
    previous,
    recipePhotos(recipe),
  );
  const stamp = await touch(db, actor.space, "recipes", id);
  return { id, stamp, removedPhotos };
}

export async function deleteRecipe(db: Db, actor: Actor, id: string) {
  const previous = await recipeRepository.getRecipe(db, actor, id);
  // Collect affected baskets before the foreign key cascade removes their meals.
  await invalidateRecipeBaskets(db, actor.space, id);
  await recipeRepository.deleteRecipe(db, actor.space, id);
  const removedPhotos = await queueUnusedPhotos(db, actor.space, previous, []);
  const stamp = await touch(db, actor.space, "recipes", id, true);
  return { id, stamp, removedPhotos };
}

export async function toggleFavorite(db: Db, actor: Actor, id: string) {
  await recipeRepository.requireRecipe(db, actor.space, id);
  await recipeRepository.toggleFavorite(db, actor, id);
  return {
    id,
    stamp: await touch(db, actor.space, "recipes", id),
    removedPhotos: [],
  };
}

export async function updateRecipeTags(
  db: Db,
  actor: Actor,
  id: string,
  added: string[],
  removed: string[],
) {
  const recipe = await recipeRepository.getRecipe(db, actor, id);
  const tagIds = [...new Set([...(recipe.tagIds ?? []), ...added])].filter(
    (tag) => !removed.includes(tag),
  );
  ensure(
    tagIds.length <= maxRecipeTags &&
      !added.some((tag) => removed.includes(tag)),
    "Sélection invalide.",
    422,
  );
  await recipeRepository.replaceTags(db, actor.space, id, tagIds);
  return {
    id,
    stamp: await touch(db, actor.space, "recipes", id),
    removedPhotos: [],
  };
}

export async function archiveRecipePhotos(
  db: Db,
  actor: Actor,
  id: string,
  originals: string[],
  paths: string[],
) {
  const recipe = await recipeRepository.getRecipe(db, actor, id);
  const current = recipePhotos(recipe);
  ensure(
    current.length === originals.length &&
      current.every((path, index) => path === originals[index]) &&
      paths.length === originals.length &&
      paths.length <= maxPhotos,
    "Photos modifiées.",
    409,
  );
  await recipeRepository.replacePhotos(db, actor.space, id, paths);
  const removedPhotos = await queueUnusedPhotos(db, actor.space, recipe, paths);
  return {
    id,
    stamp: await touch(db, actor.space, "recipes", id),
    removedPhotos,
  };
}

function sanitizeDescription(recipe: Recipe): Recipe {
  if (!recipe.descriptionHtml) return recipe;
  return {
    ...recipe,
    descriptionHtml: sanitize(recipe.descriptionHtml, {
      allowedTags: [
        "p",
        "br",
        "strong",
        "b",
        "i",
        "em",
        "u",
        "ol",
        "ul",
        "li",
        "h1",
        "h2",
        "h3",
      ],
      allowedAttributes: {},
    }),
  };
}

async function queueUnusedPhotos(
  db: Db,
  book: string,
  previous: Recipe,
  retained: string[],
) {
  const removed = recipePhotos(previous).filter(
    (path) => !retained.includes(path),
  );
  for (const path of removed) await schedule(db, book, path);
  return removed;
}

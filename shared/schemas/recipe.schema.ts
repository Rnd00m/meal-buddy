import { RecipeSource } from "../enums/recipe-source.enum.ts";
import { z } from "zod";
import { recipe, photoSource } from "../model.ts";
import { id, ids } from "./common.ts";
export const maxRecipeTags = 50;
export const createRecipeSchema = z.object({
  recipe: recipe
    .extend({
      sourceType: z
        .enum([RecipeSource.MANUAL, RecipeSource.URL, RecipeSource.OCR])
        .optional(),
    })
    .refine(
      (r) =>
        r.sourceType === undefined ||
        (r.sourceType === RecipeSource.URL) === Boolean(r.sourceUrl),
    ),
});
export const updateRecipeSchema = z.object({
  id,
  recipe: recipe.omit({ sourceUrl: true, sourceType: true }),
});
export const deleteRecipeSchema = z.object({ id });
export const toggleFavoriteSchema = z.object({ id });
export const updateRecipeTagsSchema = z.object({
  id,
  added: ids.max(maxRecipeTags),
  removed: ids.max(maxRecipeTags),
});
export const archiveRecipePhotosSchema = z.object({
  id,
  originals: z.array(photoSource),
  paths: z.array(photoSource),
});

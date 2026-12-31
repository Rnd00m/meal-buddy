import { z } from "zod";
import { recipe, photoSource } from "../model.ts";
import { id, ids } from "./common.ts";
export const maxRecipeTags = 50;
export const createRecipeSchema = z.object({ recipe });
export const updateRecipeSchema = z.object({ id, recipe });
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

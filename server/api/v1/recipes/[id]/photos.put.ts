import { defineMutationHandler } from "../../../../http/authenticated.ts";
import { writes } from "../../../../../shared/api.ts";
import { archiveRecipePhotos } from "../../../../domains/recipes/recipe.service.ts";

export default defineMutationHandler(
  writes.archivePhotos,
  ({ db, actor, input }) =>
    archiveRecipePhotos(db, actor, input.id, input.originals, input.paths),
);

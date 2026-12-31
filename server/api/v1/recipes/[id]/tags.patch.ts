import { defineMutationHandler } from "../../../../http/authenticated.ts";
import { writes } from "../../../../../shared/api.ts";
import { updateRecipeTags } from "../../../../domains/recipes/recipe.service.ts";

export default defineMutationHandler(
  writes.patchRecipeTags,
  ({ db, actor, input }) =>
    updateRecipeTags(db, actor, input.id, input.added, input.removed),
);

import { defineMutationHandler } from "../../../http/authenticated.ts";
import { writes } from "../../../../shared/api.ts";
import { updateRecipe } from "../../../domains/recipes/recipe.service.ts";

export default defineMutationHandler(
  writes.updateRecipe,
  ({ db, actor, input }) => updateRecipe(db, actor, input.id, input.recipe),
);

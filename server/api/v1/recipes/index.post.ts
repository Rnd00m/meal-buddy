import { defineMutationHandler } from "../../../http/authenticated.ts";
import { writes } from "../../../../shared/api.ts";
import { createRecipe } from "../../../domains/recipes/recipe.service.ts";

export default defineMutationHandler(
  writes.createRecipe,
  ({ db, actor, input }) => createRecipe(db, actor, input.recipe),
);

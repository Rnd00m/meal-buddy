import { defineMutationHandler } from "../../../http/authenticated.ts";
import { writes } from "../../../../shared/api.ts";
import { deleteRecipe } from "../../../domains/recipes/recipe.service.ts";

export default defineMutationHandler(
  writes.deleteRecipe,
  ({ db, actor, input }) => deleteRecipe(db, actor, input.id),
);

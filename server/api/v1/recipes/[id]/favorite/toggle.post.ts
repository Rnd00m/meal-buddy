import { defineMutationHandler } from "../../../../../http/authenticated.ts";
import { writes } from "../../../../../../shared/api.ts";
import { toggleFavorite } from "../../../../../domains/recipes/recipe.service.ts";

export default defineMutationHandler(writes.favorite, ({ db, actor, input }) =>
  toggleFavorite(db, actor, input.id),
);

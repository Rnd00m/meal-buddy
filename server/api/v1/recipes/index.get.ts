import { defineAuthenticatedHandler } from "../../../http/authenticated.ts";
import { listRecipes } from "../../../domains/recipes/recipe.repository.ts";

export default defineAuthenticatedHandler(({ db, actor }) =>
  listRecipes(db, actor),
);

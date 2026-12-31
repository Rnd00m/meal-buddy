import { defineAuthenticatedHandler } from "../../../http/authenticated.ts";
import { getRouterParam } from "h3";
import { id } from "../../../../shared/api.ts";
import { getRecipe } from "../../../domains/recipes/recipe.repository.ts";

export default defineAuthenticatedHandler(({ db, actor, event }) =>
  getRecipe(db, actor, id.parse(getRouterParam(event, "id"))),
);

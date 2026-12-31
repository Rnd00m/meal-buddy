import { defineAuthenticatedHandler } from "../../../../http/authenticated.ts";
import { getRouterParam } from "h3";
import { z } from "zod";
import { recipesForIngredient } from "../../../../domains/ingredients/ingredient.service.ts";

export default defineAuthenticatedHandler(({ db, actor, event }) =>
  recipesForIngredient(
    db,
    actor,
    z
      .string()
      .min(1)
      .max(200)
      .parse(getRouterParam(event, "ingredient", { decode: true })),
  ),
);

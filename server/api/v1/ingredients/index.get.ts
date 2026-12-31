import { defineAuthenticatedHandler } from "../../../http/authenticated.ts";
import { getQuery } from "h3";
import { z } from "zod";
import { searchIngredients } from "../../../domains/ingredients/ingredient.service.ts";

export default defineAuthenticatedHandler(({ db, actor, event }) =>
  searchIngredients(
    db,
    actor,
    z.string().max(200).default("").parse(getQuery(event).q),
  ),
);

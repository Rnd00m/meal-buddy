import { defineMutationHandler } from "../../../../../http/authenticated.ts";
import { writes } from "../../../../../../shared/api.ts";
import { removeMeal } from "../../../../../domains/baskets/meal.service.ts";

export default defineMutationHandler(writes.remove, ({ db, actor, input }) =>
  removeMeal(db, actor, input.basket, input.id),
);

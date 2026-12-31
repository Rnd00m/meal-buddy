import { defineMutationHandler } from "../../../../http/authenticated.ts";
import { writes } from "../../../../../shared/api.ts";
import { addMeal } from "../../../../domains/baskets/meal.service.ts";

export default defineMutationHandler(writes.addMeal, ({ db, actor, input }) =>
  addMeal(db, actor, input),
);

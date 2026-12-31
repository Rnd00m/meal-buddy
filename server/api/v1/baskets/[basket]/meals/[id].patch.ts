import { defineMutationHandler } from "../../../../../http/authenticated.ts";
import { writes } from "../../../../../../shared/api.ts";
import { updateMeal } from "../../../../../domains/baskets/meal.service.ts";

export default defineMutationHandler(
  writes.updateMeal,
  ({ db, actor, input }) => updateMeal(db, actor, input),
);

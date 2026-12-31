import { defineMutationHandler } from "../../../http/authenticated.ts";
import { writes } from "../../../../shared/api.ts";
import { addMealToLatestBasket } from "../../../domains/baskets/meal.service.ts";

export default defineMutationHandler(writes.firstMeal, ({ db, actor, input }) =>
  addMealToLatestBasket(db, actor, input),
);

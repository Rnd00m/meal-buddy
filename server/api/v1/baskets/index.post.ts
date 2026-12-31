import { defineMutationHandler } from "../../../http/authenticated.ts";
import { writes } from "../../../../shared/api.ts";
import { createBasket } from "../../../domains/baskets/basket.service.ts";

export default defineMutationHandler(writes.basket, ({ db, actor, input }) =>
  createBasket(db, actor, input),
);

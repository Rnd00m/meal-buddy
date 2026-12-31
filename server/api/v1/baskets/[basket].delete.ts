import { defineMutationHandler } from "../../../http/authenticated.ts";
import { writes } from "../../../../shared/api.ts";
import { deleteBasket } from "../../../domains/baskets/basket.service.ts";

export default defineMutationHandler(
  writes.deleteBasket,
  ({ db, actor, input }) => deleteBasket(db, actor, input.basket),
);

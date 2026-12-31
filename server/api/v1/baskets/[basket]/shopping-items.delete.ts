import { defineMutationHandler } from "../../../../http/authenticated.ts";
import { writes } from "../../../../../shared/api.ts";
import { removeShoppingItem } from "../../../../domains/baskets/shopping.service.ts";

export default defineMutationHandler(
  writes.removeItem,
  ({ db, actor, input }) =>
    removeShoppingItem(db, actor, input.basket, input.name),
);

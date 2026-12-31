import { defineMutationHandler } from "../../../../http/authenticated.ts";
import { writes } from "../../../../../shared/api.ts";
import { addShoppingItem } from "../../../../domains/baskets/shopping.service.ts";

export default defineMutationHandler(writes.addItem, ({ db, actor, input }) =>
  addShoppingItem(db, actor, input.basket, input.name),
);

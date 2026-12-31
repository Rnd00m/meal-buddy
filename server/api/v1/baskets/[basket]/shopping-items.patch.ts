import { defineMutationHandler } from "../../../../http/authenticated.ts";
import { writes } from "../../../../../shared/api.ts";
import { renameShoppingItem } from "../../../../domains/baskets/shopping.service.ts";

export default defineMutationHandler(
  writes.renameItem,
  ({ db, actor, input }) =>
    renameShoppingItem(db, actor, input.basket, input.original, input.name),
);

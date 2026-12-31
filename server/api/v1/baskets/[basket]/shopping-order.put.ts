import { defineMutationHandler } from "../../../../http/authenticated.ts";
import { writes } from "../../../../../shared/api.ts";
import { reorderShoppingList } from "../../../../domains/baskets/shopping.service.ts";

export default defineMutationHandler(writes.reorder, ({ db, actor, input }) =>
  reorderShoppingList(db, actor, input),
);

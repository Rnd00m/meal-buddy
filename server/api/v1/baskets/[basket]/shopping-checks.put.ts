import { defineMutationHandler } from "../../../../http/authenticated.ts";
import { writes } from "../../../../../shared/api.ts";
import { setItemChecked } from "../../../../domains/baskets/shopping.service.ts";

export default defineMutationHandler(writes.check, ({ db, actor, input }) =>
  setItemChecked(db, actor, input),
);

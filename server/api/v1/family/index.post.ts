import { defineMutationHandler } from "../../../http/authenticated.ts";
import { writes } from "../../../../shared/api.ts";
import { createFamily } from "../../../domains/families/family.service.ts";

export default defineMutationHandler(writes.family, ({ db, actor, input }) =>
  createFamily(db, actor, input.title),
);

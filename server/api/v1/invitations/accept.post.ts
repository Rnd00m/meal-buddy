import { defineMutationHandler } from "../../../http/authenticated.ts";
import { writes } from "../../../../shared/api.ts";
import { joinFamily } from "../../../domains/families/family.service.ts";

export default defineMutationHandler(writes.join, ({ db, actor, input }) =>
  joinFamily(db, actor, input.code),
);

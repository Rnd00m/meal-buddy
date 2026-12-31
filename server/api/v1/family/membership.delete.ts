import { defineMutationHandler } from "../../../http/authenticated.ts";
import { writes } from "../../../../shared/api.ts";
import { leaveFamily } from "../../../domains/families/family.service.ts";

export default defineMutationHandler(writes.leave, ({ db, actor }) =>
  leaveFamily(db, actor),
);

import { defineMutationHandler } from "../../../http/authenticated.ts";
import { writes } from "../../../../shared/api.ts";
import { deleteFamily } from "../../../domains/families/family.service.ts";

export default defineMutationHandler(writes.deleteFamily, ({ db, actor }) =>
  deleteFamily(db, actor),
);

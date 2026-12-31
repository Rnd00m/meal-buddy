import { defineMutationHandler } from "../../../http/authenticated.ts";
import { writes } from "../../../../shared/api.ts";
import { updateTag } from "../../../domains/tags/tag.service.ts";

export default defineMutationHandler(writes.updateTag, ({ db, actor, input }) =>
  updateTag(db, actor, input),
);

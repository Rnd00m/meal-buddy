import { defineMutationHandler } from "../../../http/authenticated.ts";
import { writes } from "../../../../shared/api.ts";
import { deleteTag } from "../../../domains/tags/tag.service.ts";

export default defineMutationHandler(writes.deleteTag, ({ db, actor, input }) =>
  deleteTag(db, actor, input.id),
);

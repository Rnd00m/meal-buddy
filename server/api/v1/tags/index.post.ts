import { defineMutationHandler } from "../../../http/authenticated.ts";
import { writes } from "../../../../shared/api.ts";
import { createTag } from "../../../domains/tags/tag.service.ts";

export default defineMutationHandler(writes.createTag, ({ db, actor, input }) =>
  createTag(db, actor, input),
);

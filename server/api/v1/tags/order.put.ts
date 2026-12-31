import { defineMutationHandler } from "../../../http/authenticated.ts";
import { writes } from "../../../../shared/api.ts";
import { reorderTags } from "../../../domains/tags/tag.service.ts";

export default defineMutationHandler(
  writes.reorderTags,
  ({ db, actor, input }) => reorderTags(db, actor, input.ids),
);

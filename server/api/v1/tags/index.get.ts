import { defineAuthenticatedHandler } from "../../../http/authenticated.ts";
import { listTags } from "../../../domains/tags/tag.repository.ts";

export default defineAuthenticatedHandler(({ db, actor }) =>
  listTags(db, actor.space),
);

import { defineAuthenticatedHandler } from "../../../http/authenticated.ts";
import { getQuery } from "h3";
import { z } from "zod";
import { id } from "../../../../shared/api.ts";
import { snapshot } from "../../../domains/sync/snapshot.ts";

export default defineAuthenticatedHandler(({ db, actor, event }) => {
  const q = getQuery(event);
  return snapshot(
    db,
    actor,
    q.generation === actor.generation
      ? id.optional().parse(q.space)
      : undefined,
    z.coerce.number().int().nonnegative().default(0).parse(q.since),
  );
});

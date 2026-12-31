import { defineWriteHandler } from "../../../../http/authenticated.ts";
import { getRouterParam } from "h3";
import { z } from "zod";
import { revokeShare } from "../../../../domains/shares/share.service.ts";

export default defineWriteHandler(({ db, actor, event }) =>
  revokeShare(db, actor, z.uuidv7().parse(getRouterParam(event, "id"))),
);

import { defineWriteHandler } from "../../../../http/authenticated.ts";
import { getRouterParam } from "h3";
import { z } from "zod";
import { createShare } from "../../../../domains/shares/share.service.ts";

export default defineWriteHandler(({ db, actor, event }) =>
  createShare(db, actor, z.uuidv7().parse(getRouterParam(event, "id"))),
);

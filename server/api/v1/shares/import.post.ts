import { defineWriteHandler } from "../../../http/authenticated.ts";
import { z } from "zod";
import { objects } from "../../../adapters/storage.ts";
import { importSharedRecipe } from "../../../domains/shares/share.service.ts";

export default defineWriteHandler(({ db, actor, body }) =>
  importSharedRecipe(
    db,
    actor,
    z.string().length(43).parse(body.token),
    objects(),
  ),
);

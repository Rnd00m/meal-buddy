import { getRouterParams } from "h3";
import { photoKeySchema } from "../../../../../shared/schemas/photo.schema.ts";
import { defineAuthenticatedHandler } from "../../../../http/authenticated.ts";
import { webp } from "../../../../http/api.ts";
import { objects } from "../../../../adapters/storage.ts";
import { downloadPhoto } from "../../../../domains/media/photo.service.ts";

export default defineAuthenticatedHandler(async ({ db, actor, event }) => {
  const { space, file } = getRouterParams(event);
  const key = photoKeySchema.parse(space + "/" + file);
  return webp(event, await downloadPhoto(db, actor.space, key, objects()));
});

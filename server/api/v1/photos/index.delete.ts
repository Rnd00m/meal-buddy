import { setResponseStatus } from "h3";
import { removePhotosSchema } from "../../../../shared/schemas/photo.schema.ts";
import { defineWriteHandler } from "../../../http/authenticated.ts";
import { removePhotos } from "../../../domains/media/photo.service.ts";
export default defineWriteHandler(
  async ({ db, actor, event, body }) => {
    const { paths } = removePhotosSchema.parse(body);
    await removePhotos(db, actor.space, paths);
    setResponseStatus(event, 204);
    return null;
  },
  { requireSpace: false },
);

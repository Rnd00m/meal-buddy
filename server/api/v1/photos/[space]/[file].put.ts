import { getHeader, getRouterParams, setResponseStatus } from "h3";
import { z } from "zod";
import { maxPhotoBytes } from "../../../../../shared/photos.ts";
import { photoKeySchema } from "../../../../../shared/schemas/photo.schema.ts";
import { defineWriteHandler } from "../../../../http/authenticated.ts";
import { readBytes } from "../../../../http/api.ts";
import { objects } from "../../../../adapters/storage.ts";
import { ensure } from "../../../../errors.ts";
import { uploadPhoto } from "../../../../domains/media/photo.service.ts";

export default defineWriteHandler(
  async ({ db, actor, event }) => {
    const { space, file } = getRouterParams(event);
    photoKeySchema.parse(space + "/" + file);
    ensure(
      space === actor.space &&
        getHeader(event, "content-type") === "image/webp",
    );
    const id = z.uuidv7().parse(file.slice(0, -5));
    const bytes = await readBytes(event, maxPhotoBytes);
    await uploadPhoto(db, actor.space, id, bytes, objects(), actor.person);
    setResponseStatus(event, 204);
    return null;
  },
  { requireSpace: false, binary: true },
);

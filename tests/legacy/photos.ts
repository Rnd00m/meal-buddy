import express, { type Request } from "express";
import { z } from "zod";
import { maxPhotoBytes } from "../../shared/photos.ts";
import { ApiError } from "./cookbook.ts";

export interface PhotoStorage {
  put(path: string, bytes: Buffer): Promise<void>;
  get(path: string): Promise<Buffer>;
  remove(paths: string[]): Promise<void>;
}
const photoPath = z.string().regex(/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.webp$/);
export function photoRouter(storage: (req: Request) => PhotoStorage) {
  const router = express.Router();
  router.get("/photos/:space/:file", async (req, res) => {
    const path = photoPath.parse(req.params.space + "/" + req.params.file);
    res
      .set("Cache-Control", "private, no-store")
      .type("image/webp")
      .send(await storage(req).get(path));
  });
  router.put(
    "/photos/:space/:file",
    express.raw({ type: "image/webp", limit: maxPhotoBytes }),
    async (req, res) => {
      const path = photoPath.parse(req.params.space + "/" + req.params.file);
      if (
        !Buffer.isBuffer(req.body) ||
        req.body.toString("ascii", 0, 4) !== "RIFF" ||
        req.body.toString("ascii", 8, 12) !== "WEBP"
      )
        throw new ApiError(422, "INVALID_PHOTO", "Image WebP invalide.");
      await storage(req).put(path, req.body);
      res.sendStatus(204);
    },
  );
  router.delete("/photos", async (req, res) => {
    const { paths } = z
      .object({ paths: z.array(photoPath).min(1).max(1000) })
      .parse(req.body);
    await storage(req).remove(paths);
    res.sendStatus(204);
  });
  return router;
}

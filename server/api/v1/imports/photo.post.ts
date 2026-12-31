import { webp } from "../../../http/api.ts";
import { defineImportHandler } from "../../../http/import.ts";
import { importPhoto } from "../../../domains/imports/photo.ts";

export default defineImportHandler(60, async (url, event) =>
  webp(event, await importPhoto(url)),
);

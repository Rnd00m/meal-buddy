import sharp from "sharp";
import {
  maxPhotoBytes,
  photoSizes,
  photoQualities,
} from "../../../shared/photos.ts";
import { download } from "./download.ts";

export async function compressPhoto(bytes: Buffer) {
  const input = sharp(bytes, { limitInputPixels: 40_000_000, pages: 1 });
  const { format, compression } = await input.metadata();
  if (
    !["jpeg", "png", "webp", "gif"].includes(format) &&
    !(format === "heif" && compression === "av1")
  )
    throw Error("Image non prise en charge");
  for (const side of photoSizes) {
    const resized = input
      .clone()
      .rotate()
      .resize(side, side, { fit: "inside", withoutEnlargement: true });
    for (const quality of photoQualities) {
      const webp = await resized.clone().webp({ quality }).toBuffer();
      if (webp.length <= maxPhotoBytes) return webp;
    }
  }
  throw Error("Photo trop volumineuse");
}

export async function importPhoto(url: string) {
  const { bytes } = await download(new URL(url), "photo");
  return compressPhoto(bytes);
}

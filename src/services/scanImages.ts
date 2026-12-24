const maxScanSide = 2200;
import type { Region } from "./scanText";

export type ScanPage = {
  region: Region;
  source: HTMLCanvasElement;
  preview: string;
  horizontal: number[];
  vertical: number[];
};

function canvas(width: number, height: number) {
  const element = document.createElement("canvas");
  element.width = Math.max(1, Math.round(width));
  element.height = Math.max(1, Math.round(height));
  return element;
}

export async function preparePage(file: File): Promise<ScanPage> {
  if (
    file.size > 20 * 1024 * 1024 ||
    !["image/jpeg", "image/png", "image/webp"].includes(file.type)
  )
    throw new Error("Choisissez une image JPEG, PNG ou WebP de 20 Mo maximum.");
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("Photo illisible.");
  });
  try {
    const scale = Math.min(
      1,
      maxScanSide / Math.max(bitmap.width, bitmap.height),
    );
    const source = canvas(bitmap.width * scale, bitmap.height * scale);
    const context = source.getContext("2d")!;
    context.fillStyle = "white";
    context.fillRect(0, 0, source.width, source.height);
    context.drawImage(bitmap, 0, 0, source.width, source.height);
    return {
      region: "auto",
      source,
      preview: source.toDataURL("image/jpeg", 0.76),
      horizontal: [0, 100],
      vertical: [0, 100],
    };
  } finally {
    bitmap.close();
  }
}

export function cropPage({
  source,
  horizontal: [left, right],
  vertical: [top, bottom],
}: ScanPage) {
  if (right - left < 5 || bottom - top < 5)
    throw new Error("Agrandissez la zone à analyser.");
  const cropped = canvas(
    (source.width * (right - left)) / 100,
    (source.height * (bottom - top)) / 100,
  );
  cropped
    .getContext("2d")!
    .drawImage(
      source,
      (-source.width * left) / 100,
      (-source.height * top) / 100,
    );
  return cropped;
}

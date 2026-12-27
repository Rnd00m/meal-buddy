import type { Region } from "./scanText";

const maxScanSide = 2400;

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

// A local mean preserves faint print in shadows. The summed-area table makes
// the cost per pixel independent of the size of the surrounding window.
export function enhancePrint(image: HTMLCanvasElement) {
  const ctx = image.getContext("2d")!;
  const { width, height } = image;
  const pixels = ctx.getImageData(0, 0, width, height);
  const { data } = pixels;
  const stride = width + 1;
  const sums = new Uint32Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    let sum = 0;
    for (let x = 0; x < width; x++) {
      const i = 4 * (y * width + x);
      data[i] = (data[i] + data[i + 1] * 2 + data[i + 2]) / 4;
      sum += data[i];
      sums[(y + 1) * stride + x + 1] = sums[y * stride + x + 1] + sum;
    }
  }
  const radius = Math.max(9, Math.round(Math.max(width, height) / 115));
  for (let y = 0; y < height; y++) {
    const top = Math.max(0, y - radius),
      bottom = Math.min(height, y + radius + 1);
    for (let x = 0; x < width; x++) {
      const left = Math.max(0, x - radius),
        right = Math.min(width, x + radius + 1);
      const mean =
        (sums[bottom * stride + right] -
          sums[bottom * stride + left] -
          sums[top * stride + right] +
          sums[top * stride + left]) /
        ((right - left) * (bottom - top));
      const i = 4 * (y * width + x);
      data[i] = data[i + 1] = data[i + 2] = 255 - (mean - data[i] - 5) * 4;
    }
  }
  ctx.putImageData(pixels, 0, 0);
}

// A thin display font benefits from slightly thicker strokes on a separate pass.
export function titleImage(
  image: HTMLCanvasElement,
  box: { x0: number; y0: number; x1: number; y1: number },
  angle: number,
) {
  const { x0, y0, x1, y1 } = box;
  const title = canvas(x1 - x0 + 50, y1 - y0 + 140);
  const ctx = title.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, title.width, title.height);
  ctx.globalCompositeOperation = "darken";
  ctx.translate(image.width / 2 - x0 + 25, image.height / 2 - y0 + 70);
  ctx.rotate(angle);
  for (let x = 0; x < 3; x++)
    for (let y = 0; y < 3; y++)
      ctx.drawImage(image, x - image.width / 2, y - image.height / 2);
  return title;
}
export function rotatePage(source: HTMLCanvasElement, clockwise: boolean) {
  const result = canvas(source.height, source.width);
  const ctx = result.getContext("2d")!;
  ctx.translate(result.width / 2, result.height / 2);
  ctx.rotate(((clockwise ? 1 : -1) * Math.PI) / 2);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  return result;
}

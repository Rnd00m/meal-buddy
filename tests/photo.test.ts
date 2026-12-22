import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { compressPhoto, importPhoto } from "../server/photo.ts";
import { extract } from "../server/extract.ts";

test("A large, noisy image becomes a WebP within the private bucket limit", async () => {
  const bytes = await sharp(randomBytes(1600 * 1000 * 3), {
    raw: { width: 1600, height: 1000, channels: 3 },
  })
    .png()
    .toBuffer();
  const webp = await compressPhoto(bytes);
  const meta = await sharp(webp).metadata();
  assert.equal(meta.format, "webp");
  assert(meta.width <= 960 && meta.height <= 960);
  assert(webp.length <= 204800);
});
test("Reject non-raster files and private photo sources", async () => {
  await assert.rejects(
    compressPhoto(
      Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>',
      ),
    ),
  );
  await assert.rejects(compressPhoto(Buffer.from("not a photo")));
  for (const link of [
    "https://127.0.0.1/a",
    "https://169.254.169.254/a",
    "http://example.org/photo",
    "file:///tmp/test",
  ])
    await assert.rejects(importPhoto(link));
});
test("Resolve the cover relative to the recipe page", () => {
  const html =
    '<script type="application/ld+json">{"@type":"Recipe","image":{"url":"../photos/a.jpg"}}</script>';
  assert.equal(
    extract(html, new URL("https://example.org/recipes/r")).image,
    "https://example.org/photos/a.jpg",
  );
});

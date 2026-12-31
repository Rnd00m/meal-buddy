import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { compressPhoto, importPhoto } from "../server/domains/imports/photo.ts";
import { extract } from "../shared/extract.ts";

test("A large, noisy image becomes a WebP within the private bucket limit", async () => {
  const bytes = await sharp(randomBytes(1600 * 1000 * 3), {
    raw: { width: 1600, height: 1000, channels: 3 },
  })
    .png()
    .toBuffer();
  const webp = await compressPhoto(bytes);
  const meta = await sharp(webp).metadata();
  assert.equal(meta.format, "webp");
  assert(meta.width <= 1280 && meta.height <= 1280);
  assert(webp.length <= 300 * 1024);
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

test("Marmiton placeholders are skipped in favour of a real cover", () => {
  const html =
    '<script type="application/ld+json">{"@type":"Recipe","image":"https://www.marmiton.org/assets/images/default-recipe-picture_80x80-6PRRwF3.jpg"}</script>';
  assert.equal(extract(html).image, "");
  const real = "https://assets.afcdn.com/recipe/cover.jpg";
  assert.equal(
    extract(html + '<meta property="og:image" content="' + real + '">').image,
    real,
  );
});

test("High-quality covers use the full resolution without upscaling small photos", async () => {
  for (const width of [640, 1920]) {
    const source = await sharp({
      create: { width, height: width / 2, channels: 3, background: "orange" },
    })
      .png()
      .toBuffer();
    const meta = await sharp(await compressPhoto(source)).metadata();
    assert.equal(meta.width, Math.min(width, 1280));
    assert.equal(meta.height, meta.width / 2);
  }
});

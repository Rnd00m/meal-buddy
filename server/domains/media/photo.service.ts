import type { Db } from "../../database/client.ts";
import type { Storage } from "../../adapters/storage.ts";
import { digest, v7 } from "../../ids.ts";
import { ensure } from "../../errors.ts";
import { insertPhoto, requirePhoto } from "./photo.repository.ts";
import { schedule } from "./cleanup.ts";

export async function downloadPhoto(
  db: Db,
  book: string,
  key: string,
  files: Storage,
) {
  await requirePhoto(db, book, key);
  return files.get(key);
}

export async function uploadPhoto(
  db: Db,
  book: string,
  id: string,
  bytes: Buffer,
  files: Storage,
) {
  ensure(
    bytes.toString("ascii", 0, 4) === "RIFF" &&
      bytes.toString("ascii", 8, 12) === "WEBP",
    "Photo invalide.",
    422,
  );
  return storePhoto(db, book, id, bytes, files);
}

export async function copyPhoto(
  db: Db,
  book: string,
  source: string,
  files: Storage,
) {
  const bytes = await files.get(source);
  return storePhoto(db, book, v7(), bytes, files);
}

async function storePhoto(
  db: Db,
  book: string,
  id: string,
  bytes: Buffer,
  files: Storage,
) {
  const key = book + "/" + id + ".webp";
  await insertPhoto(db, book, id, key, digest(bytes));
  await files.put(key, bytes);
  return key;
}

export async function removePhotos(db: Db, book: string, paths: string[]) {
  for (const path of paths) await schedule(db, book, path);
}

import { del, get, keys, set } from "idb-keyval";
import { client } from "./supabase";
import { importPhoto } from "./imports";
import { MAX_SOURCE_PHOTO_BYTES } from "@shared/importLimits";
import {
  maxPhotoKiB,
  maxPhotoBytes,
  photoSizes,
  photoQualities,
} from "@shared/photos";
const bucket = "meal-photos";
export const isStored = (image: string) =>
  /^[a-f0-9-]{36}\/[a-f0-9-]{36}\.webp$/.test(image);
async function uploadPhoto(space: string, blob: Blob) {
  if (blob.type !== "image/webp" || !blob.size || blob.size > maxPhotoBytes)
    throw new Error(
      `La photo doit être au format WebP et ne pas dépasser ${maxPhotoKiB} Ko.`,
    );
  const path = space + "/" + crypto.randomUUID() + ".webp";
  const { error } = await client()
    .storage.from(bucket)
    .upload(path, blob, { contentType: "image/webp", cacheControl: "3600" });
  if (error)
    throw new Error(
      "Envoi de la photo impossible. Vérifiez votre connexion et le stockage Supabase.",
    );
  return path;
}
const cleanupPrefix = "meal-buddy:remove-photos:";
async function deleteBatch(key: string, paths: string[]) {
  const { error } = await client().storage.from(bucket).remove(paths);
  if (error) throw new Error("Le nettoyage des photos a échoué.");
  await del(key).catch(() => {
    /* The next attempt is idempotent. */
  });
}
export async function removePhotos(paths: string[]) {
  if (!paths.length) return;
  const key = cleanupPrefix + paths[0];
  // Retain failed batches for reconnection. Storage RLS protects any file
  // still referenced by a recipe, even if an RPC response was lost.
  await set(key, paths).catch(() => {
    /* Still attempt deletion without IndexedDB. */
  });
  await deleteBatch(key, paths);
}
export async function retryPhotoCleanup(space: string) {
  const prefix = cleanupPrefix + space + "/";
  for (const key of await keys().catch(() => [])) {
    if (typeof key !== "string" || !key.startsWith(prefix)) continue;
    const paths = await get<string[]>(key);
    if (
      paths?.length &&
      paths.every((p) => isStored(p) && p.startsWith(space + "/"))
    )
      await deleteBatch(key, paths);
  }
}
export async function downloadPhoto(path: string) {
  const { data, error } = await client().storage.from(bucket).download(path);
  if (error) throw error;
  return data;
}
export async function optimizePhoto(file: File): Promise<Blob> {
  if (
    !["image/jpeg", "image/webp", "image/png"].includes(file.type) ||
    file.size > MAX_SOURCE_PHOTO_BYTES
  )
    throw new Error(
      "Choisissez un fichier JPEG, PNG ou WebP de 15 Mo maximum.",
    );
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("Photo illisible.");
  });
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Conversion indisponible.");
    for (const side of photoSizes) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of photoQualities) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/webp", quality / 100),
        );
        if (blob?.type === "image/webp" && blob.size <= maxPhotoBytes)
          return blob;
      }
    }
    throw new Error(
      `Impossible de compresser cette image en WebP sous ${maxPhotoKiB} Ko.`,
    );
  } finally {
    bitmap.close();
  }
}

export async function storeGallery(space: string, photos: (string | Blob)[]) {
  const uploaded: string[] = [];
  const paths: string[] = [];
  try {
    for (const photo of photos) {
      if (typeof photo === "string" && isStored(photo)) {
        paths.push(photo);
        continue;
      }
      const blob = typeof photo === "string" ? await importPhoto(photo) : photo;
      const path = await uploadPhoto(space, blob);
      uploaded.push(path);
      paths.push(path);
    }
    return { paths, uploaded };
  } catch (e) {
    if (uploaded.length) await removePhotos(uploaded);
    throw e;
  }
}

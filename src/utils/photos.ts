import { client } from "./supabase";
const bucket = "meal-photos";
export const isStored = (image: string) =>
  /^[a-f0-9-]{36}\/[a-f0-9-]{36}\.webp$/.test(image);
export const maxBytes = 200 * 1024;
export async function uploadPhoto(space: string, blob: Blob) {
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
export async function removePhotos(paths: string[]) {
  const { error } = await client().storage.from(bucket).remove(paths);
  if (error) throw new Error("Le nettoyage de la photo a échoué.");
}
export async function downloadPhoto(path: string) {
  const { data, error } = await client().storage.from(bucket).download(path);
  if (error) throw error;
  return data;
}
export async function optimizePhoto(file: File): Promise<Blob> {
  if (
    !["image/jpeg", "image/webp", "image/png"].includes(file.type) ||
    file.size > 15 * 1024 * 1024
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
    for (const side of [960, 800, 640, 480]) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.8, 0.65, 0.5]) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/webp", quality),
        );
        if (blob?.type === "image/webp" && blob.size <= maxBytes) return blob;
      }
    }
    throw new Error(
      "Impossible de compresser cette image en WebP sous 200 Ko.",
    );
  } finally {
    bitmap.close();
  }
}

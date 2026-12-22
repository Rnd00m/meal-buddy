import { client } from "./supabase";
import type { Recipe } from "@shared/model";
export class ImportUnavailable extends Error {}

async function request(path: "import" | "photo", url: string) {
  const { data } = await client().auth.getSession();
  const response = await fetch("/api/" + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + data.session?.access_token,
    },
    body: JSON.stringify({ url }),
  });
  if (
    response.status === 404 ||
    (response.ok &&
      path === "photo" &&
      !response.headers.get("content-type")?.startsWith("image/webp"))
  )
    throw new ImportUnavailable(
      "Service /api/" +
        path +
        " absent. Vérifiez le déploiement ou redémarrez le serveur local.",
    );
  if (response.status === 429)
    throw new ImportUnavailable("Trop de requêtes. Réessayez dans une minute.");
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    if (response.status === 400)
      throw new Error(result?.message ?? "Vérifiez le lien.");
    throw new ImportUnavailable(
      result?.message ?? "Import indisponible (HTTP " + response.status + ").",
    );
  }
  return response;
}

export async function importRecipe(url: string): Promise<Recipe> {
  return (await request("import", url)).json();
}
export async function importPhoto(url: string) {
  return (await request("photo", url)).blob();
}

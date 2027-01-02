import { authorization } from "@/services/supabase";
import { API } from "@shared/api";
import { mutate } from "./client";
import type { Recipe } from "@shared/model";
export class ImportUnavailable extends Error {}

async function request(path: "recipe" | "photo", url: string) {
  const headers = await authorization();
  headers.set("Content-Type", "application/json");
  const endpoint = API + "/imports/" + path;
  const response = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({ url }),
  });
  if (
    response.status === 404 ||
    (response.ok &&
      path === "photo" &&
      !response.headers.get("content-type")?.startsWith("image/webp"))
  )
    throw new ImportUnavailable(
      "Service " +
        endpoint +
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
  return mutate(["imports", "recipe"], async () =>
    (await request("recipe", url)).json(),
  );
}
export async function importPhoto(url: string) {
  return mutate(["imports", "photo"], async () =>
    (await request("photo", url)).blob(),
  );
}

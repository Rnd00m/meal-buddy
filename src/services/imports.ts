import { client } from "./supabase";
import type { Recipe } from "@shared/model";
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
  if (response.status === 429)
    throw new Error("Trop de requêtes. Réessayez dans une minute.");
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new Error(
      result?.message ?? "Import indisponible. Réessayez plus tard.",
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

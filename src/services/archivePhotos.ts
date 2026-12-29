import { recipePhotos, type Card } from "@shared/model";
import { changeRequest } from "@/api/cookbook.api";
import { removePhotos, storeGallery } from "./photos";
import type { cookbookSync } from "./sync";
import { ImportUnavailable } from "@/api/imports.api";

const running = new Set<string>();

// Only process committed recipes from a fresh server snapshot. The database
// compares the original gallery under the space lock before replacing it.
export async function archivePhotos(
  sync: ReturnType<typeof cookbookSync>,
  recipes: Card[],
) {
  const { space, user } = sync;
  if (!space || running.has(space)) return;
  const legacy = recipes.filter((r) => r.image.startsWith("https://"));
  if (!legacy.length) return;
  running.add(space);
  const failures: string[] = [];
  try {
    for (const recipe of legacy) {
      if (!navigator.onLine || sync.space !== space || sync.user !== user)
        return;
      const originals = recipePhotos(recipe);
      let stage = "copie de la photo";
      try {
        const { paths, uploaded } = await storeGallery(space, originals);
        stage = "sauvegarde dans Supabase";
        const { data, error } = await changeRequest({
          act: "archivePhotos",
          expected: space,
          args: { id: recipe.id, originals, paths },
        });
        if (error) {
          await removePhotos(uploaded);
          if (error.message === "Galerie modifiée.") continue;
          if (error.message === "Action inconnue")
            throw new ImportUnavailable(
              "Appliquez la migration Supabase des photos.",
            );
          throw new Error(
            error.code === "P0001"
              ? error.message
              : "Erreur Supabase " + error.code,
          );
        }
        if (sync.space === space && sync.user === user) {
          stage = "synchronisation du carnet";
          await sync.update(data.stamp);
        }
      } catch (e) {
        if (sync.space !== space || sync.user !== user || !navigator.onLine)
          return;
        if (e instanceof ImportUnavailable) throw e;
        const reason = e instanceof Error ? e.message : "Erreur de connexion.";
        failures.push(
          "Échec de la " + stage + " pour « " + recipe.title + " ». " + reason,
        );
      }
    }
  } finally {
    running.delete(space);
  }
  if (failures.length && sync.space === space && sync.user === user) {
    const more =
      failures.length > 1
        ? " Recettes concernées au total · " + failures.length
        : "";
    throw new Error(failures[0] + more);
  }
}

import { recipePhotos, type Card } from "@shared/model";
import { client } from "./supabase";
import { removePhotos, storeGallery } from "./photos";
import type { cookbookSync } from "./sync";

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
  let failed = 0;
  try {
    for (const recipe of legacy) {
      if (!navigator.onLine || sync.space !== space || sync.user !== user)
        return;
      const originals = recipePhotos(recipe);
      let migrationMissing = false;
      try {
        const { paths, uploaded } = await storeGallery(space, originals);
        const { data, error } = await client().rpc("meal_change", {
          act: "archivePhotos",
          expected: space,
          args: { id: recipe.id, originals, paths },
        });
        if (error) {
          migrationMissing = error.message === "Action inconnue";
          await removePhotos(uploaded);
          if (error.message === "Galerie modifiée.") continue;
          failed++;
        } else if (sync.space === space && sync.user === user) {
          await sync.update(data.stamp);
        }
      } catch {
        failed++;
      }
      if (migrationMissing)
        throw new Error("Appliquez la migration Supabase des photos.");
    }
  } finally {
    running.delete(space);
  }
  if (failed && sync.space === space && sync.user === user)
    throw new Error(
      "Certaines anciennes photos n’ont pas pu être copiées. Leurs liens sont conservés pour une prochaine tentative.",
    );
}

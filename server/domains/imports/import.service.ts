import { RecipeSource } from "../../../shared/enums/recipe-source.enum.ts";
import { normalizeSourceUrl } from "../../../shared/source-url.ts";
import { download, MAX_REDIRECTS } from "./download.ts";
import { extract } from "../../../shared/extract.ts";
export { extract };
const COVER_TIMEOUT_MS = 4_000;

export async function importRecipe(url: string) {
  const page = await download(new URL(url), "page");
  const recipe = extract(page.bytes.toString(), page.url, page.truncated);
  // Wayback can archive the page without the cover. Check headers only.
  if (recipe.image && new URL(recipe.image).hostname === "web.archive.org") {
    try {
      await download(
        new URL(recipe.image),
        "photo-head",
        MAX_REDIRECTS,
        AbortSignal.timeout(COVER_TIMEOUT_MS),
      );
    } catch {
      recipe.image = "";
    }
  }
  return {
    ...recipe,
    sourceUrl: normalizeSourceUrl(url),
    sourceType: RecipeSource.URL,
  };
}

import { download } from "./download.ts";
import { extract } from "./extract.ts";
export { extract };
export { ingredient } from "../shared/ingredient.ts";

export async function importRecipe(url: string) {
  const page = await download(new URL(url), "page");
  const recipe = extract(page.bytes.toString(), page.url, page.truncated);
  // Wayback can archive the page without the cover. Check headers only.
  if (recipe.image && new URL(recipe.image).hostname === "web.archive.org") {
    try {
      await download(
        new URL(recipe.image),
        "photo-head",
        3,
        AbortSignal.timeout(4000),
      );
    } catch {
      recipe.image = "";
    }
  }
  return recipe;
}

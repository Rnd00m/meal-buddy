import { download } from "./download.ts";
import { extract } from "./extract.ts";
export { extract };
export { ingredient } from "./ingredient.ts";

export async function importRecipe(url: string) {
  const page = await download(new URL(url), "page");
  return extract(page.bytes.toString(), page.url);
}

import { del, get, set } from "idb-keyval";
import type { State } from "../../shared/model";

const key = "meal-buddy:cookbook:v1";
type Snapshot = Pick<State, "recipes" | "baskets" | "name"> & { owner: string };

// A single user-scoped snapshot. Never persist credentials or Storage responses.
export function saveCookbook(owner: string, { name, recipes, baskets }: State) {
  return set(key, { owner, name, recipes, baskets } satisfies Snapshot);
}
export function clearCookbook() {
  return del(key);
}
export async function readCookbook(uid: string) {
  const cached = await get<Snapshot>(key);
  if (!cached || cached.owner !== uid) return;
  return {
    name: cached.name,
    recipes: cached.recipes,
    baskets: cached.baskets,
  };
}

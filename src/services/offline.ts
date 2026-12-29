import {
  createStore,
  del,
  get,
  set,
  update,
  promisifyRequest,
} from "idb-keyval";
import type { State } from "@shared/model";
import type { BasketEdit } from "@shared/basketEdits";

const key = "meal-buddy:cookbook:v1";
type Snapshot = Pick<
  State,
  | "recipes"
  | "baskets"
  | "tags"
  | "name"
  | "shoppingHistory"
  | "ingredientHistory"
> & {
  owner: string;
  space: string;
};

// Store only server-confirmed data here. Device edits live separately, so a
// delayed Realtime snapshot cannot overwrite the shopping cart on this device.
export function saveCookbook(
  owner: string,
  space: string,
  { name, recipes, baskets, tags, ingredientHistory, shoppingHistory }: State,
) {
  return set(key, {
    owner,
    space,
    name,
    recipes,
    baskets,
    tags,
    ingredientHistory,
    shoppingHistory,
  } satisfies Snapshot);
}
export async function clearCookbook() {
  const cached = await get<Snapshot>(key);
  await del(key);
  if (cached?.space) {
    const queue = editsKey(cached.owner, cached.space);
    if (!(await readEdits(queue)).length) await del(queue);
  }
}
export async function readCookbook(uid: string) {
  const cached = await get<Snapshot>(key);
  if (!cached || cached.owner !== uid) return;
  return cached;
}

export const editsKey = (uid: string, space: string) =>
  "meal-buddy:edits:" + uid + ":" + space;
export async function readEdits(key: string) {
  return (await get<BasketEdit[]>(key)) ?? [];
}
export function appendEdit(key: string, edit: BasketEdit) {
  return update<BasketEdit[]>(key, (edits = []) => [...edits, edit]);
}
// Keep the read and removal in a single transaction. An empty queue would
// otherwise outlive the personal cookbook when its owner joins a family.
const editStore = createStore("keyval-store", "keyval");
export function forgetEdit(key: string, token: string) {
  return editStore("readwrite", (store) => {
    const request = store.get(key);
    request.onsuccess = () => {
      const edits: BasketEdit[] = request.result ?? [];
      const remaining = edits.filter((edit) => edit.token !== token);
      if (remaining.length) store.put(remaining, key);
      else store.delete(key);
    };
    return promisifyRequest(store.transaction);
  });
}

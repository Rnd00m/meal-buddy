import { createStore, get, update, promisifyRequest } from "idb-keyval";
import type { State } from "@shared/model";
import type { BasketEdit } from "@shared/basketEdits";

const key = "meal-buddy:cookbook:v2";
type Snapshot = Pick<
  State,
  | "accountId"
  | "revision"
  | "generation"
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
  {
    accountId,
    revision,
    generation,
    name,
    recipes,
    baskets,
    tags,
    ingredientHistory,
    shoppingHistory,
  }: State,
) {
  const slot = [key, generation ?? "local", accountId ?? owner, space].join(
    ":",
  );
  return editStore("readwrite", (store) => {
    const previous = store.get(key);
    previous.onsuccess = () => {
      if (
        typeof previous.result === "string" &&
        previous.result.startsWith(key + ":") &&
        previous.result !== slot
      )
        store.delete(previous.result);
      store.put(
        {
          generation,
          accountId,
          revision,
          owner,
          space,
          name,
          recipes,
          baskets,
          tags,
          ingredientHistory,
          shoppingHistory,
        } satisfies Snapshot,
        slot,
      );
      store.put(slot, key);
    };
    return promisifyRequest(store.transaction);
  });
}
// The snapshot itself identifies the only account available on this device.
// Never store a credential here. Keep edits isolated until the same account
// and workspace are confirmed again by the server.
export function clearCookbook() {
  return editStore("readwrite", (store) => {
    store.delete(key);
    store.delete(IDBKeyRange.bound(key + ":", key + ":\uffff"));
    return promisifyRequest(store.transaction);
  });
}
export async function readCookbook() {
  const slot = await get<string>(key);
  if (!slot || typeof slot !== "string" || !slot.startsWith(key + ":")) return;
  const cached = await get<Snapshot>(slot);
  if (
    !cached?.owner ||
    !cached.space ||
    !Array.isArray(cached.recipes) ||
    !Array.isArray(cached.baskets)
  )
    return;
  return cached;
}

export const editsKey = (uid: string, space: string, generation = "local") =>
  "meal-buddy:edits:v2:" + generation + ":" + uid + ":" + space;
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

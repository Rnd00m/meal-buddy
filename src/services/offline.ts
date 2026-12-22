import { del, get, set, update } from "idb-keyval";
import type { State } from "@shared/model";
import type { BasketEdit } from "./basketEdits";

const key = "meal-buddy:cookbook:v1";
type Snapshot = Pick<State, "recipes" | "baskets" | "tags" | "name"> & {
  owner: string;
  space: string;
};

// Store only server-confirmed data here. Device edits live separately, so a
// delayed Realtime snapshot cannot overwrite the shopping cart on this device.
export function saveCookbook(
  owner: string,
  space: string,
  { name, recipes, baskets, tags }: State,
) {
  return set(key, {
    owner,
    space,
    name,
    recipes,
    baskets,
    tags,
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
export function forgetEdit(key: string, token: string) {
  return update<BasketEdit[]>(key, (edits = []) =>
    edits.filter((edit) => edit.token !== token),
  );
}

import { z } from "zod";
import {
  recipe,
  portions,
  label,
  photoSource,
  type Card,
  type State,
  type RecipeTag,
  type Basket,
} from "./model.ts";

export const API = "/api/v1";
export const SPACE_HEADER = "X-Cookbook";
export const TIMEOUT_MS = 12000;
export const id = z.uuid();
const ids = z.array(id).max(500);
const key = z.string().min(1).max(800);
const article = z.string().trim().min(1).max(120);
const tag = {
  name: label.max(32),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
};
const meal = { recipeId: id, count: portions };
const save = { recipe };
const none = {};
export enum Method {
  Create = "POST",
  Update = "PATCH",
  Set = "PUT",
  Remove = "DELETE",
}
function route<T extends z.ZodRawShape>(
  method: Method,
  path: string,
  action: string,
  fields: T,
) {
  return { method, path, action, schema: z.object(fields) };
}
const { Create, Update, Set, Remove } = Method;
export const writes = {
  createRecipe: route(Create, "/recipes", "save", save),
  updateRecipe: route(Update, "/recipes/:id", "save", { id, ...save }),
  deleteRecipe: route(Remove, "/recipes/:id", "deleteRecipe", { id }),
  favorite: route(Create, "/recipes/:id/favorite/toggle", "favorite", { id }),
  patchRecipeTags: route(Update, "/recipes/:id/tags", "patchRecipeTags", {
    id,
    added: ids.max(50),
    removed: ids.max(50),
  }),
  archivePhotos: route(Set, "/recipes/:id/photos", "archivePhotos", {
    id,
    originals: z.array(photoSource),
    paths: z.array(photoSource),
  }),
  createTag: route(Create, "/tags", "saveTag", tag),
  updateTag: route(Update, "/tags/:id", "saveTag", { id, ...tag }),
  deleteTag: route(Remove, "/tags/:id", "deleteTag", { id }),
  reorderTags: route(Set, "/tags/order", "reorderTags", { ids }),
  basket: route(Create, "/baskets", "basket", {
    title: label,
    defaultServings: portions.nullish(),
  }),
  deleteBasket: route(Remove, "/baskets/:basket", "deleteBasket", {
    basket: id,
  }),
  firstMeal: route(Create, "/meals", "meal", { title: label, ...meal }),
  addMeal: route(Create, "/baskets/:basket/meals", "meal", {
    basket: id,
    ...meal,
  }),
  updateMeal: route(Update, "/baskets/:basket/meals/:id", "meal", {
    basket: id,
    id,
    ...meal,
  }),
  remove: route(Remove, "/baskets/:basket/meals/:id", "remove", {
    basket: id,
    id,
  }),
  check: route(Set, "/baskets/:basket/shopping-checks", "check", {
    basket: id,
    key,
    checked: z.boolean(),
  }),
  reorder: route(Set, "/baskets/:basket/shopping-order", "reorder", {
    basket: id,
    keys: z.array(key).min(1).max(10000),
    checked: z.boolean(),
  }),
  addItem: route(Create, "/baskets/:basket/shopping-items", "manualItem", {
    basket: id,
    name: article,
  }),
  renameItem: route(Update, "/baskets/:basket/shopping-items", "manualItem", {
    basket: id,
    original: article,
    name: article,
  }),
  removeItem: route(Remove, "/baskets/:basket/shopping-items", "manualItem", {
    basket: id,
    name: article,
  }),
  family: route(Create, "/family", "family", { title: label }),
  deleteFamily: route(Remove, "/family", "deleteFamily", none),
  leave: route(Remove, "/family/membership", "leave", none),
  removeMember: route(Remove, "/family/members/:member", "removeMember", {
    member: z.string().regex(/^\d+$/),
  }),
  invite: route(Create, "/family/invitations", "invite", none),
  join: route(Create, "/invitations/accept", "join", { code: id }),
} as const;
export type Operation = keyof typeof writes;
export type RequestFor<K extends Operation> = z.input<
  (typeof writes)[K]["schema"]
>;
export type ChangeResult = {
  stamp?: string;
  removedPhotos?: string[];
  removedPhoto?: string;
  id?: string;
  basketId?: string;
  code?: string;
};
type Row<T, K extends string> = {
  id: string;
  created: number;
  kind: K;
  body: T | null;
};
export type Change =
  Row<Card, "recipes"> | Row<Basket, "baskets"> | Row<RecipeTag, "tags">;
export type Snapshot = Omit<State, "recipes" | "baskets" | "tags"> & {
  space: string;
  revision: number;
  stamp: string;
  changes: Change[];
};
export function operationFor(
  action: string,
  args: Record<string, unknown>,
): Operation {
  switch (action) {
    case "save":
    case "saveGallery":
      return args.id ? "updateRecipe" : "createRecipe";
    case "saveTag":
      return args.id ? "updateTag" : "createTag";
    case "meal":
      return !args.basket ? "firstMeal" : args.id ? "updateMeal" : "addMeal";
    case "manualItem":
      return args.original ? "renameItem" : args.add ? "addItem" : "removeItem";
    default:
      if (Object.hasOwn(writes, action)) return action as Operation;
      throw new Error("Action inconnue");
  }
}

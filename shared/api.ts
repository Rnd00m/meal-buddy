import type { z } from "zod";
import type { Card, State, RecipeTag, Basket } from "./model.ts";
export { id } from "./schemas/common.ts";
import * as recipe from "./schemas/recipe.schema.ts";
import * as tag from "./schemas/tag.schema.ts";
import * as basket from "./schemas/basket.schema.ts";
import * as family from "./schemas/family.schema.ts";

export const API = "/api/v1";
export const IDEMPOTENCY_HEADER = "Idempotency-Key";
export const SPACE_HEADER = "X-Cookbook";
export const TIMEOUT_MS = 12000;
export enum Method {
  Create = "POST",
  Update = "PATCH",
  Set = "PUT",
  Remove = "DELETE",
}
function route<S extends z.ZodObject>(
  method: Method,
  path: string,
  action: string,
  schema: S,
) {
  return { method, path, action, schema };
}

// Keep the existing operation IDs for OpenAPI and previously queued offline writes.
function withOperationIds<T extends Record<string, object>>(routes: T) {
  return Object.fromEntries(
    Object.entries(routes).map(([operationId, route]) => [
      operationId,
      { ...route, operationId },
    ]),
  ) as { [K in keyof T]: T[K] & { operationId: K } };
}
const { Create, Update, Set, Remove } = Method;
export const writes = withOperationIds({
  createRecipe: route(Create, "/recipes", "save", recipe.createRecipeSchema),
  updateRecipe: route(
    Update,
    "/recipes/:id",
    "save",
    recipe.updateRecipeSchema,
  ),
  deleteRecipe: route(
    Remove,
    "/recipes/:id",
    "deleteRecipe",
    recipe.deleteRecipeSchema,
  ),
  favorite: route(
    Create,
    "/recipes/:id/favorite/toggle",
    "favorite",
    recipe.toggleFavoriteSchema,
  ),
  patchRecipeTags: route(
    Update,
    "/recipes/:id/tags",
    "patchRecipeTags",
    recipe.updateRecipeTagsSchema,
  ),
  archivePhotos: route(
    Set,
    "/recipes/:id/photos",
    "archivePhotos",
    recipe.archiveRecipePhotosSchema,
  ),
  createTag: route(Create, "/tags", "saveTag", tag.createTagSchema),
  updateTag: route(Update, "/tags/:id", "saveTag", tag.updateTagSchema),
  deleteTag: route(Remove, "/tags/:id", "deleteTag", tag.deleteTagSchema),
  reorderTags: route(Set, "/tags/order", "reorderTags", tag.reorderTagsSchema),
  basket: route(Create, "/baskets", "basket", basket.createBasketSchema),
  deleteBasket: route(
    Remove,
    "/baskets/:basket",
    "deleteBasket",
    basket.deleteBasketSchema,
  ),
  firstMeal: route(
    Create,
    "/meals",
    "meal",
    basket.addMealToLatestBasketSchema,
  ),
  addMeal: route(
    Create,
    "/baskets/:basket/meals",
    "meal",
    basket.addMealSchema,
  ),
  updateMeal: route(
    Update,
    "/baskets/:basket/meals/:id",
    "meal",
    basket.updateMealSchema,
  ),
  remove: route(
    Remove,
    "/baskets/:basket/meals/:id",
    "remove",
    basket.removeMealSchema,
  ),
  check: route(
    Set,
    "/baskets/:basket/shopping-checks",
    "check",
    basket.setItemCheckedSchema,
  ),
  reorder: route(
    Set,
    "/baskets/:basket/shopping-order",
    "reorder",
    basket.reorderShoppingListSchema,
  ),
  addItem: route(
    Create,
    "/baskets/:basket/shopping-items",
    "manualItem",
    basket.addShoppingItemSchema,
  ),
  renameItem: route(
    Update,
    "/baskets/:basket/shopping-items",
    "manualItem",
    basket.renameShoppingItemSchema,
  ),
  removeItem: route(
    Remove,
    "/baskets/:basket/shopping-items",
    "manualItem",
    basket.removeShoppingItemSchema,
  ),
  family: route(Create, "/family", "family", family.createFamilySchema),
  deleteFamily: route(
    Remove,
    "/family",
    "deleteFamily",
    family.deleteFamilySchema,
  ),
  leave: route(Remove, "/family/membership", "leave", family.leaveFamilySchema),
  removeMember: route(
    Remove,
    "/family/members/:member",
    "removeMember",
    family.removeFamilyMemberSchema,
  ),
  invite: route(
    Create,
    "/family/invitations",
    "invite",
    family.inviteFamilyMemberSchema,
  ),
  join: route(Create, "/invitations/accept", "join", family.joinFamilySchema),
});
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

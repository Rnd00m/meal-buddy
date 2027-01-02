import type { UserRole } from "./enums/user-role.enum.ts";
import type { UserPermission } from "./enums/user-permission.enum.ts";
import type { CookbookRole } from "./enums/cookbook-role.enum.ts";
import type { CookbookType } from "./enums/cookbook-type.enum.ts";
import { RecipeSource } from "./enums/recipe-source.enum.ts";
import {
  capitalizeItem,
  pluralProduct,
  displayUnit,
  savedShoppingKeys,
  shoppingKey,
  normalizeIngredient,
  shoppingMeasure,
} from "./ingredients.ts";
import { z } from "zod";
import { MAX_IMPORT_URL_LENGTH } from "./importLimits.ts";
export const label = z.string().trim().min(1).max(200);
export const portions = z.int().min(1).max(999);
export const maxDescriptionLength = 2000;
export const maxPhotos = 6;
export const photoSource = z.union([
  z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.webp$/),
  z.url({ protocol: /^https$/ }).max(MAX_IMPORT_URL_LENGTH),
]);
const duration = z.int().min(0).max(10000);
export const sourceUrl = z
  .url({ protocol: /^https?$/ })
  .max(MAX_IMPORT_URL_LENGTH)
  .refine((value) => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return !url.username && !url.password;
  });
export const recipe = z.object({
  sourceUrl: sourceUrl.optional(),
  sourceType: z.enum(RecipeSource).optional(),
  title: label,
  description: z.string().trim().max(maxDescriptionLength).optional(),
  descriptionHtml: z.string().max(64000).optional(),
  tagIds: z.array(z.uuid()).max(50).optional(),
  category: label,
  minutes: duration,
  prepMinutes: duration.optional(),
  cookMinutes: duration.optional(),
  servings: portions,
  image: photoSource.or(z.literal("")),
  extraImages: z
    .array(photoSource)
    .max(maxPhotos - 1)
    .optional(),
  ingredients: z
    .array(
      z
        .object({
          name: label,
          qty: z.number().positive().max(1e7).nullable(),
          unit: z.string().trim().max(40),
        })
        .transform(normalizeIngredient),
    )
    .min(1)
    .max(200),
  steps: z.string().max(30000),
});
export type Recipe = z.infer<typeof recipe>;
export function recipePhotos(recipe: Recipe) {
  return recipe.image ? [recipe.image, ...(recipe.extraImages ?? [])] : [];
}
export type Card = Recipe & {
  id: string;
  isFavorite?: boolean;
  createdBy?: string | null;
  createdAt?: string;
  updatedAt?: string;
};
export type Meal = {
  id: string;
  recipeId: string;
  count: number;
  date?: string;
  slot?: string;
};
export type Basket = {
  id: string;
  title: string;
  defaultServings?: number;
  start?: string;
  end?: string;
  meals: Meal[];
  checked: string[];
  shoppingOrder?: string[];
  manualItems?: string[];
};
export type RecipeTag = {
  position?: number;
  id: string;
  name: string;
  color: string;
};
export type State = {
  generation?: string;
  accountId?: string;
  revision?: number;
  ingredientHistory?: string[];
  shoppingHistory?: string[];
  tags: RecipeTag[];
  role?: UserRole;
  permissions?: UserPermission[];
  cookbookRole?: CookbookRole;
  cookbookType?: CookbookType;
  owner?: boolean;
  canInvite?: boolean;
  name: string;
  email: string;
  family: string;
  members: string[];
  memberKeys?: Record<string, string> | null;
  recipes: Card[];
  baskets: Basket[];
};
export function amount(n: number | null) {
  return n === null
    ? ""
    : n.toLocaleString("fr-FR", { maximumFractionDigits: 3 });
}
export function scale(r: Recipe, count: number) {
  return r.ingredients.map((i) => ({
    ...i,
    qty: i.qty === null ? null : (i.qty * count) / r.servings,
  }));
}
export type ShoppingItem = { key: string; text: string; manualName?: string };
export function shopping(b: Basket, recipes: Card[]): ShoppingItem[] {
  const items = new Map<
    string,
    Recipe["ingredients"][number] & { key: string }
  >();
  const saved = savedShoppingKeys([...b.checked, ...(b.shoppingOrder ?? [])]);
  for (const m of b.meals) {
    const r = recipes.find((x) => x.id === m.recipeId);
    if (!r) continue;
    for (const i of scale(r, m.count)) {
      const { unit, qty } = shoppingMeasure(i.unit, i.qty);
      const key = shoppingKey(i.name, unit, qty);
      const prev = items.get(key);
      if (!prev) {
        items.set(key, {
          name: i.name,
          unit,
          qty,
          key: saved.get(key) ?? key,
        });
      } else if (prev.qty !== null && qty !== null) {
        prev.qty += qty;
      }
    }
  }
  const ingredients = [...items.values()].map((i) => ({
    key: i.key,
    text: capitalizeItem(
      [
        amount(i.qty),
        displayUnit(i.unit, i.qty),
        !i.unit && i.qty !== null && i.qty >= 2
          ? pluralProduct(i.name)
          : i.name,
      ]
        .filter(Boolean)
        .join(" "),
    ),
  }));
  return [
    ...ingredients,
    ...(b.manualItems ?? []).map((manualName) => ({
      key: manualKey(manualName),
      manualName,
      text: capitalizeItem(manualName),
    })),
  ];
}
export function manualKey(name: string) {
  return "manual:" + name;
}

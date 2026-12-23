import { ingredientKey, shoppingMeasure } from "./ingredients.ts";
import { z } from "zod";
export const label = z.string().trim().min(1).max(200);
export const portions = z.int().min(1).max(999);
export const maxDescriptionLength = 2000;
export const maxPhotos = 6;
export const photoSource = z.union([
  z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.webp$/),
  z.url({ protocol: /^https$/ }).max(3000),
]);
export const recipe = z.object({
  title: label,
  description: z.string().trim().max(maxDescriptionLength).optional(),
  descriptionHtml: z.string().max(64000).optional(),
  tagIds: z.array(z.uuid()).max(50).optional(),
  category: label,
  minutes: z.int().min(0).max(10000),
  servings: portions,
  image: photoSource.or(z.literal("")),
  extraImages: z
    .array(photoSource)
    .max(maxPhotos - 1)
    .optional(),
  ingredients: z
    .array(
      z.object({
        name: label,
        qty: z.number().positive().max(1e7).nullable(),
        unit: z.string().trim().max(40),
      }),
    )
    .min(1)
    .max(200),
  steps: z.string().max(30000),
});
export type Recipe = z.infer<typeof recipe>;
export function recipePhotos(recipe: Recipe) {
  return recipe.image ? [recipe.image, ...(recipe.extraImages ?? [])] : [];
}
export type Card = Recipe & { id: string; fans: string[] };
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
};
export type RecipeTag = {
  position?: number;
  id: string;
  name: string;
  color: string;
};
export type State = {
  tags: RecipeTag[];
  owner?: boolean;
  name: string;
  email: string;
  family: string;
  members: string[];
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
export function shopping(b: Basket, recipes: Card[]) {
  const items = new Map<
    string,
    Recipe["ingredients"][number] & { key: string }
  >();
  // Keep the stored identifiers of rows checked or moved before normalization.
  const saved = new Set([...b.checked, ...(b.shoppingOrder ?? [])]);
  for (const m of b.meals) {
    const r = recipes.find((x) => x.id === m.recipeId);
    if (!r) continue;
    for (const i of scale(r, m.count)) {
      const { unit, qty } = shoppingMeasure(i.unit, i.qty);
      const key = JSON.stringify([ingredientKey(i.name), unit, qty === null]);
      const prev = items.get(key);
      if (!prev) {
        const originalUnit = i.unit.toLowerCase();
        const oldUnit =
          qty !== null && ["kg", "cl", "l"].includes(originalUnit)
            ? unit
            : originalUnit;
        const oldKey = JSON.stringify([
          i.name.toLowerCase(),
          oldUnit,
          qty === null,
        ]);
        items.set(key, {
          name: i.name,
          unit,
          qty,
          key: saved.has(oldKey) ? oldKey : key,
        });
      } else if (prev.qty !== null && qty !== null) {
        prev.qty += qty;
        if (
          prev.qty > 1 &&
          i.name.toLowerCase() === prev.name.toLowerCase() + "s"
        )
          prev.name = i.name;
      }
    }
  }
  return [...items.values()].map((i) => ({
    key: i.key,
    text: [amount(i.qty), i.unit, i.name].filter(Boolean).join(" "),
  }));
}

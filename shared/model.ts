import { z } from "zod";
export const label = z.string().trim().min(1).max(200);
export const portions = z.int().min(1).max(999);
export const maxPhotos = 6;
export const photoSource = z.union([
  z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.webp$/),
  z.url({ protocol: /^https$/ }).max(3000),
]);
export const recipe = z.object({
  title: label,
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
export type State = {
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
  const items = new Map<string, Recipe["ingredients"][number]>();
  for (const m of b.meals) {
    const r = recipes.find((x) => x.id === m.recipeId);
    if (!r) continue;
    for (const i of scale(r, m.count)) {
      i.unit = i.unit.toLowerCase();
      if (i.qty !== null && ["kg", "cl", "l"].includes(i.unit)) {
        i.qty *= i.unit === "cl" ? 10 : 1000;
        i.unit = i.unit === "kg" ? "g" : "ml";
      }
      const key = JSON.stringify([
        i.name.toLowerCase(),
        i.unit,
        i.qty === null,
      ]);
      const prev = items.get(key);
      if (prev?.qty && i.qty) i.qty += prev.qty;
      items.set(key, i);
    }
  }
  return [...items].map(([key, i]) => ({
    key,
    text: [amount(i.qty), i.unit, i.name].filter(Boolean).join(" "),
  }));
}

import { z } from "zod";
import { label, portions } from "../model.ts";
import { id } from "./common.ts";
const meal = { recipeId: id, count: portions };
const key = z.string().min(1).max(800);
const article = z.string().trim().min(1).max(120);
export const createBasketSchema = z.object({
  title: label,
  defaultServings: portions.nullish(),
});
export const deleteBasketSchema = z.object({
  basket: id,
});
export const addMealToLatestBasketSchema = z.object({ title: label, ...meal });
export const addMealSchema = z.object({
  basket: id,
  ...meal,
});
export const updateMealSchema = z.object({
  basket: id,
  id,
  ...meal,
});
export const removeMealSchema = z.object({
  basket: id,
  id,
});
export const setItemCheckedSchema = z.object({
  basket: id,
  key,
  checked: z.boolean(),
});
export const reorderShoppingListSchema = z.object({
  basket: id,
  keys: z.array(key).min(1).max(10000),
  checked: z.boolean(),
});
export const addShoppingItemSchema = z.object({
  basket: id,
  name: article,
});
export const renameShoppingItemSchema = z.object({
  basket: id,
  original: article,
  name: article,
});
export const removeShoppingItemSchema = z.object({
  basket: id,
  name: article,
});

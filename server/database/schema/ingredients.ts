import {
  integer,
  text,
  doublePrecision,
  unique,
  primaryKey,
  foreignKey,
  index,
} from "drizzle-orm/pg-core";
import { mealBuddy, timestamps, businessId, cascade } from "./columns.ts";
import { cookbooks } from "./cookbooks.ts";
import { recipes } from "./recipes.ts";

export const ingredients = mealBuddy.table(
  "ingredients",
  {
    book: businessId("cookbook_id")
      .notNull()
      .references(() => cookbooks.id, cascade),
    id: businessId("id").primaryKey(),
    ...timestamps(),
    key: text("normalized_name").notNull(),
    name: text().notNull(),
  },
  (t) => [unique().on(t.book, t.id), unique().on(t.book, t.key)],
);
export const lines = mealBuddy.table(
  "recipe_ingredients",
  {
    book: businessId("cookbook_id").notNull(),
    recipe: businessId("recipe_id").notNull(),
    position: integer().notNull(),
    ingredient: businessId("ingredient_id").notNull(),
    name: text().notNull(),
    qty: doublePrecision(),
    unit: text().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.recipe, t.position] }),
    index("by_ingredient").on(t.ingredient),
    foreignKey({
      columns: [t.book, t.ingredient],
      foreignColumns: [ingredients.book, ingredients.id],
    }),
    foreignKey({
      columns: [t.book, t.recipe],
      foreignColumns: [recipes.book, recipes.id],
    }).onDelete("cascade"),
  ],
);

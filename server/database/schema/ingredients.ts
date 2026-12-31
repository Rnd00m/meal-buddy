import {
  pgTable,
  integer,
  text,
  doublePrecision,
  unique,
  primaryKey,
  foreignKey,
  index,
} from "drizzle-orm/pg-core";
import { businessId, cascade } from "./columns.ts";
import { books } from "./cookbooks.ts";
import { recipes } from "./recipes.ts";

export const ingredients = pgTable(
  "ingredients",
  {
    book: businessId("book").references(() => books.id, cascade),
    id: businessId("id").primaryKey(),
    key: text().notNull(),
    name: text().notNull(),
  },
  (t) => [unique().on(t.book, t.id), unique().on(t.book, t.key)],
);
export const lines = pgTable(
  "lines",
  {
    book: businessId("book").notNull(),
    recipe: businessId("recipe").notNull(),
    position: integer().notNull(),
    ingredient: businessId("ingredient").notNull(),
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

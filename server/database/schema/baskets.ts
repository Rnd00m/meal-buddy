import { sql } from "drizzle-orm";
import {
  pgTable,
  pgView,
  jsonb,
  integer,
  text,
  unique,
  primaryKey,
  foreignKey,
  check,
} from "drizzle-orm/pg-core";
import type { Basket } from "../../../shared/model.ts";
import { businessId, cascade } from "./columns.ts";
import { books } from "./cookbooks.ts";
import { recipes } from "./recipes.ts";

export const baskets = pgTable(
  "baskets",
  {
    book: businessId("book").references(() => books.id, cascade),
    id: businessId("id").primaryKey(),
    title: text().notNull(),
    servings: integer(),
    starts: text(),
    ends: text(),
  },
  (t) => [unique().on(t.book, t.id)],
);
export const meals = pgTable(
  "meals",
  {
    book: businessId("book").notNull(),
    basket: businessId("basket").notNull(),
    id: businessId("id").primaryKey(),
    recipe: businessId("recipe").notNull(),
    portions: integer().notNull(),
    day: text(),
    slot: text(),
    position: integer().notNull(),
  },
  (t) => [
    unique().on(t.basket, t.recipe),
    check("positive_portions", sql`${t.portions}>0`),
    foreignKey({
      columns: [t.book, t.basket],
      foreignColumns: [baskets.book, baskets.id],
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.book, t.recipe],
      foreignColumns: [recipes.book, recipes.id],
    }).onDelete("cascade"),
  ],
);
export const shoppingKinds = [
  "checked",
  "shoppingOrder",
  "manualItems",
] as const;
export const shopping = pgTable(
  "shopping",
  {
    basket: businessId("basket")
      .notNull()
      .references(() => baskets.id, cascade),
    kind: text({ enum: shoppingKinds }).notNull(),
    position: integer().notNull(),
    value: text().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.basket, t.kind, t.position] }),
    check(
      "shopping_kind",
      sql`${t.kind} in ('checked','shoppingOrder','manualItems')`,
    ),
  ],
);
export const history = pgTable(
  "history",
  {
    book: businessId("book")
      .notNull()
      .references(() => books.id, cascade),
    position: integer().notNull(),
    name: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.book, t.position] })],
);
export const basketView = pgView("basket_view", {
  book: businessId("book"),
  id: businessId("id").notNull(),
  data: jsonb().$type<Omit<Basket, "id">>().notNull(),
}).existing();

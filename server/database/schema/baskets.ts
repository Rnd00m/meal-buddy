import { users } from "./users.ts";
import { sql } from "drizzle-orm";
import {
  jsonb,
  integer,
  text,
  unique,
  primaryKey,
  foreignKey,
  check,
} from "drizzle-orm/pg-core";
import type { Basket } from "../../../shared/model.ts";
import {
  mealBuddy,
  instant,
  timestamps,
  businessId,
  cascade,
} from "./columns.ts";
import { cookbooks } from "./cookbooks.ts";
import { recipes } from "./recipes.ts";

export const baskets = mealBuddy.table(
  "baskets",
  {
    book: businessId("cookbook_id")
      .notNull()
      .references(() => cookbooks.id, cascade),
    id: businessId("id").primaryKey(),
    createdBy: businessId("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    ...timestamps(),
    title: text().notNull(),
    servings: integer(),
    starts: text(),
    ends: text(),
  },
  (t) => [unique().on(t.book, t.id)],
);
export const meals = mealBuddy.table(
  "basket_meals",
  {
    book: businessId("cookbook_id").notNull(),
    basket: businessId("basket_id").notNull(),
    id: businessId("id").primaryKey(),
    recipe: businessId("recipe_id").notNull(),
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
export const shopping = mealBuddy.table(
  "shopping_items",
  {
    basket: businessId("basket_id")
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
export const history = mealBuddy.table(
  "shopping_history",
  {
    book: businessId("cookbook_id")
      .notNull()
      .references(() => cookbooks.id, cascade),
    key: text("normalized_name").notNull(),
    usageCount: integer("usage_count").notNull().default(1),
    lastUsedAt: instant("last_used_at").notNull().defaultNow(),
    name: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.book, t.key] })],
);
export const basketView = mealBuddy
  .view("basket_view", {
    book: businessId("cookbook_id"),
    id: businessId("id").notNull(),
    data: jsonb().$type<Omit<Basket, "id">>().notNull(),
  })
  .existing();

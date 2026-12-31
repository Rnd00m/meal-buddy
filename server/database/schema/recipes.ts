import { sql } from "drizzle-orm";
import {
  pgTable,
  pgView,
  integer,
  jsonb,
  text,
  unique,
  primaryKey,
  uniqueIndex,
  foreignKey,
  check,
} from "drizzle-orm/pg-core";
import type { Recipe } from "../../../shared/model.ts";
import { businessId, cascade } from "./columns.ts";
import { books, members } from "./cookbooks.ts";

export const recipes = pgTable(
  "recipes",
  {
    book: businessId("book").references(() => books.id, cascade),
    id: businessId("id").primaryKey(),
    title: text().notNull(),
    category: text().notNull(),
    servings: integer().notNull(),
    minutes: integer().notNull(),
    prep: integer(),
    cook: integer(),
    description: text(),
    html: text(),
  },
  (t) => [
    unique().on(t.book, t.id),
    check("positive_servings", sql`${t.servings}>0`),
  ],
);
export const steps = pgTable(
  "steps",
  {
    recipe: businessId("recipe")
      .notNull()
      .references(() => recipes.id, cascade),
    position: integer().notNull(),
    body: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.recipe, t.position] })],
);
export const tags = pgTable(
  "tags",
  {
    book: businessId("book").references(() => books.id, cascade),
    id: businessId("id").primaryKey(),
    name: text().notNull(),
    color: text().notNull(),
    position: integer(),
  },
  (t) => [
    unique().on(t.book, t.id),
    uniqueIndex("unique_tag").on(t.book, sql`lower(${t.name})`),
  ],
);
export const recipeTags = pgTable(
  "recipe_tags",
  {
    book: businessId("book").notNull(),
    recipe: businessId("recipe").notNull(),
    tag: businessId("tag").notNull(),
    position: integer().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.recipe, t.tag] }),
    foreignKey({
      columns: [t.book, t.recipe],
      foreignColumns: [recipes.book, recipes.id],
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.book, t.tag],
      foreignColumns: [tags.book, tags.id],
    }).onDelete("cascade"),
  ],
);
export const favorites = pgTable(
  "favorites",
  {
    book: businessId("book").notNull(),
    person: businessId("person").notNull(),
    recipe: businessId("recipe").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.person, t.recipe] }),
    foreignKey({
      columns: [t.book, t.person],
      foreignColumns: [members.book, members.person],
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.book, t.recipe],
      foreignColumns: [recipes.book, recipes.id],
    }).onDelete("cascade"),
  ],
);
export const recipeView = pgView("recipe_view", {
  book: businessId("book"),
  id: businessId("id").notNull(),
  data: jsonb().$type<Recipe>().notNull(),
}).existing();

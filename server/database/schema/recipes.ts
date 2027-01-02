import { RecipeSource } from "../../../shared/enums/recipe-source.enum.ts";
import { users } from "./users.ts";
import { sql } from "drizzle-orm";
import {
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
import {
  mealBuddy,
  creation,
  timestamps,
  businessId,
  cascade,
} from "./columns.ts";
import { cookbooks, members } from "./cookbooks.ts";

export const recipeSource = mealBuddy.enum("recipe_source", RecipeSource);
export const recipes = mealBuddy.table(
  "recipes",
  {
    book: businessId("cookbook_id")
      .notNull()
      .references(() => cookbooks.id, cascade),
    id: businessId("id").primaryKey(),
    createdBy: businessId("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    ...timestamps(),
    sourceUrl: text("source_url"),
    sourceType: recipeSource("source_type")
      .notNull()
      .default(RecipeSource.MANUAL),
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
    unique("recipe_source_per_cookbook").on(t.book, t.sourceUrl),
    check(
      "recipe_source_url",
      sql`(${t.sourceType} = 'url') = (${t.sourceUrl} is not null)`,
    ),
    check("positive_servings", sql`${t.servings}>0`),
  ],
);
export const steps = mealBuddy.table(
  "recipe_steps",
  {
    recipe: businessId("recipe_id")
      .notNull()
      .references(() => recipes.id, cascade),
    position: integer().notNull(),
    body: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.recipe, t.position] })],
);
export const tags = mealBuddy.table(
  "tags",
  {
    book: businessId("cookbook_id")
      .notNull()
      .references(() => cookbooks.id, cascade),
    id: businessId("id").primaryKey(),
    name: text().notNull(),
    ...timestamps(),
    color: text().notNull(),
    position: integer(),
  },
  (t) => [
    unique().on(t.book, t.id),
    uniqueIndex("unique_tag").on(t.book, sql`lower(${t.name})`),
  ],
);
export const recipeTags = mealBuddy.table(
  "recipe_tags",
  {
    book: businessId("cookbook_id").notNull(),
    recipe: businessId("recipe_id").notNull(),
    tag: businessId("tag_id").notNull(),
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
export const favorites = mealBuddy.table(
  "recipe_favorites",
  {
    book: businessId("cookbook_id").notNull(),
    ...creation(),
    person: businessId("user_id").notNull(),
    recipe: businessId("recipe_id").notNull(),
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
export const recipeView = mealBuddy
  .view("recipe_view", {
    book: businessId("cookbook_id"),
    id: businessId("id").notNull(),
    data: jsonb().$type<Recipe>().notNull(),
  })
  .existing();

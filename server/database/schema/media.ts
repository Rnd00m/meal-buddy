import { users } from "./users.ts";
import {
  integer,
  text,
  unique,
  primaryKey,
  foreignKey,
} from "drizzle-orm/pg-core";
import {
  mealBuddy,
  creation,
  timestamps,
  businessId,
  instant,
  cascade,
} from "./columns.ts";
import { cookbooks, members } from "./cookbooks.ts";
import { recipes } from "./recipes.ts";

export const media = mealBuddy.table(
  "media",
  {
    book: businessId("cookbook_id")
      .notNull()
      .references(() => cookbooks.id, cascade),
    id: businessId("id").primaryKey(),
    createdBy: businessId("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    ...timestamps(),
    objectKey: text("object_key").unique().notNull(),
    sha256: text().notNull(),
    mimeType: text("mime_type").notNull(),
    size: integer("size_bytes").notNull(),
  },
  (t) => [unique().on(t.book, t.id)],
);
export const photos = mealBuddy.table(
  "recipe_photos",
  {
    book: businessId("cookbook_id").notNull(),
    recipe: businessId("recipe_id").notNull(),
    position: integer().notNull(),
    media: businessId("media_id").unique().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.recipe, t.position] }),
    foreignKey({
      columns: [t.book, t.recipe],
      foreignColumns: [recipes.book, recipes.id],
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.book, t.media],
      foreignColumns: [media.book, media.id],
    }),
  ],
);
export const cleanup = mealBuddy.table("media_cleanup", {
  objectKey: text("object_key").primaryKey(),
  queued: instant("queued_at").notNull().defaultNow(),
});
export const shares = mealBuddy.table(
  "recipe_shares",
  {
    ...creation(),
    digest: text().primaryKey(),
    book: businessId("cookbook_id").notNull(),
    recipe: businessId("recipe_id").notNull(),
    issuer: businessId("created_by").notNull(),
  },
  (t) => [
    unique().on(t.book, t.recipe),
    foreignKey({
      columns: [t.book, t.issuer],
      foreignColumns: [members.book, members.person],
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.book, t.recipe],
      foreignColumns: [recipes.book, recipes.id],
    }).onDelete("cascade"),
  ],
);
export const imports = mealBuddy.table(
  "recipe_imports",
  {
    ...creation(),
    digest: text().notNull(),
    book: businessId("cookbook_id").notNull(),
    recipe: businessId("recipe_id").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.digest, t.book] }),
    foreignKey({
      columns: [t.book, t.recipe],
      foreignColumns: [recipes.book, recipes.id],
    }).onDelete("cascade"),
  ],
);

import {
  pgTable,
  integer,
  text,
  unique,
  primaryKey,
  foreignKey,
} from "drizzle-orm/pg-core";
import { businessId, instant, cascade } from "./columns.ts";
import { books, members } from "./cookbooks.ts";
import { recipes } from "./recipes.ts";

export const media = pgTable(
  "media",
  {
    book: businessId("book").references(() => books.id, cascade),
    id: businessId("id").primaryKey(),
    objectKey: text("object_key").unique().notNull(),
    sha256: text(),
  },
  (t) => [unique().on(t.book, t.id)],
);
export const photos = pgTable(
  "photos",
  {
    book: businessId("book").notNull(),
    recipe: businessId("recipe").notNull(),
    position: integer().notNull(),
    media: businessId("media").unique().notNull(),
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
export const cleanup = pgTable("cleanup", {
  objectKey: text("object_key").primaryKey(),
  queued: instant("queued").notNull().defaultNow(),
});
export const shares = pgTable(
  "shares",
  {
    digest: text().primaryKey(),
    book: businessId("book").notNull(),
    recipe: businessId("recipe").notNull(),
    issuer: businessId("issuer").notNull(),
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
export const imports = pgTable(
  "imports",
  {
    digest: text().notNull(),
    book: businessId("book").notNull(),
    recipe: businessId("recipe").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.digest, t.book] }),
    foreignKey({
      columns: [t.book, t.recipe],
      foreignColumns: [recipes.book, recipes.id],
    }).onDelete("cascade"),
  ],
);

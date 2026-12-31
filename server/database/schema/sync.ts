import { sql } from "drizzle-orm";
import {
  pgTable,
  boolean,
  text,
  bigint,
  jsonb,
  primaryKey,
  foreignKey,
  index,
  check,
} from "drizzle-orm/pg-core";
import type { ChangeResult } from "../../../shared/api.ts";
import { businessId, instant, cascade } from "./columns.ts";
import { books, members } from "./cookbooks.ts";
export const deployment = pgTable(
  "deployment",
  {
    singleton: boolean().primaryKey().default(true),
    generation: businessId("generation").notNull(),
    opened: boolean().notNull().default(false),
    firstWrite: instant("first_write"),
  },
  (t) => [check("singleton", sql`${t.singleton}`)],
);
export const changes = pgTable(
  "changes",
  {
    book: businessId("book")
      .notNull()
      .references(() => books.id, cascade),
    kind: text({ enum: ["recipes", "baskets", "tags"] }).notNull(),
    id: businessId("id").notNull(),
    created: bigint({ mode: "number" }).generatedByDefaultAsIdentity(),
    revision: bigint({ mode: "number" }).notNull(),
    deleted: boolean().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.book, t.id] }),
    index("sync").on(t.book, t.revision),
    check("change_kind", sql`${t.kind} in ('recipes','baskets','tags')`),
  ],
);
export const operations = pgTable(
  "operations",
  {
    person: businessId("person").notNull(),
    book: businessId("book").notNull(),
    token: businessId("token").notNull(),
    fingerprint: text().notNull(),
    result: jsonb().$type<ChangeResult>().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.person, t.book, t.token] }),
    foreignKey({
      columns: [t.book, t.person],
      foreignColumns: [members.book, members.person],
    }).onDelete("cascade"),
  ],
);
export const mapping = pgTable(
  "mapping",
  {
    source: text().notNull(),
    kind: text().notNull(),
    legacy: text().notNull(),
    target: businessId("target").unique().notNull(),
  },
  (t) => [primaryKey({ columns: [t.source, t.kind, t.legacy] })],
);
export const fingerprints = pgTable("fingerprints", {
  name: text().primaryKey(),
  hash: text().notNull(),
});

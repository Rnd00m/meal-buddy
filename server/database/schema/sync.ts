import { sql } from "drizzle-orm";
import {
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
import { mealBuddy, creation, businessId, cascade } from "./columns.ts";
import { cookbooks, members } from "./cookbooks.ts";
export const appState = mealBuddy.table(
  "app_state",
  {
    singleton: boolean().primaryKey().default(true),
    generation: businessId("generation").notNull(),
    ...creation(),
  },
  (t) => [check("singleton", sql`${t.singleton}`)],
);
export const changes = mealBuddy.table(
  "sync_changes",
  {
    book: businessId("cookbook_id")
      .notNull()
      .references(() => cookbooks.id, cascade),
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
export const operations = mealBuddy.table(
  "sync_operations",
  {
    person: businessId("user_id").notNull(),
    book: businessId("cookbook_id").notNull(),
    token: businessId("token").notNull(),
    ...creation(),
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

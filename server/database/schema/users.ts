import {
  pgTable,
  text,
  boolean,
  primaryKey,
  unique,
} from "drizzle-orm/pg-core";
import { businessId, cascade } from "./columns.ts";

export const users = pgTable("users", {
  id: businessId("id").primaryKey(),
  name: text().notNull(),
  email: text().notNull(),
  confirmed: boolean().notNull(),
});
export const identities = pgTable(
  "user_identities",
  {
    provider: text().notNull(),
    subject: text().notNull(),
    user: businessId("user_id")
      .notNull()
      .references(() => users.id, cascade),
  },
  (t) => [
    primaryKey({ columns: [t.provider, t.subject] }),
    unique().on(t.provider, t.user),
  ],
);
export const permissions = pgTable(
  "permissions",
  {
    user: businessId("user_id")
      .notNull()
      .references(() => users.id, cascade),
    permission: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.user, t.permission] })],
);

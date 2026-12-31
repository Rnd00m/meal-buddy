import { sql } from "drizzle-orm";
import {
  pgTable,
  text,
  boolean,
  bigint,
  primaryKey,
  unique,
  uniqueIndex,
  check,
  foreignKey,
  type ForeignKeyBuilder,
} from "drizzle-orm/pg-core";
import { businessId, instant, cascade } from "./columns.ts";
import { users } from "./users.ts";

// The baseline defers both manager constraints until commit so that the
// book and its first member can be created in a single transaction.
export const books = pgTable(
  "books",
  {
    id: businessId("id").primaryKey(),
    family: text().notNull(),
    manager: businessId("manager")
      .notNull()
      .references(() => users.id),
    revision: bigint({ mode: "number" }).notNull().default(0),
    stamp: businessId("stamp").notNull(),
  },
  (t): ForeignKeyBuilder[] => [
    foreignKey({
      columns: [t.id, t.manager],
      foreignColumns: [members.book, members.person],
    }),
  ],
);
export const members = pgTable(
  "members",
  {
    book: businessId("book")
      .notNull()
      .references(() => books.id, cascade),
    person: businessId("person")
      .notNull()
      .references(() => users.id, cascade),
    personal: boolean().notNull(),
    active: boolean().notNull(),
    joined: instant("joined")
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (t) => [
    primaryKey({ columns: [t.book, t.person] }),
    unique().on(t.person, t.personal),
    uniqueIndex("active_book")
      .on(t.person)
      .where(sql`${t.active}`),
    check("personal_or_active", sql`${t.personal} or ${t.active}`),
  ],
);
export const invitations = pgTable(
  "invitations",
  {
    digest: text().primaryKey(),
    book: businessId("book").references(() => books.id, cascade),
    issuer: businessId("issuer").references(() => users.id, cascade),
    expires: instant("expires").notNull(),
    reserved: businessId("reserved").references(() => users.id, cascade),
    allowsSignup: boolean("allows_signup").notNull(),
    email: text(),
    legacy: boolean().notNull().default(false),
  },
  (t) => [
    check(
      "issuer_or_legacy",
      sql`${t.issuer} is not null or (${t.legacy} and ${t.book} is null)`,
    ),
  ],
);

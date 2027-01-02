import { CookbookType } from "../../../shared/enums/cookbook-type.enum.ts";
import { sql } from "drizzle-orm";
import {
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
import {
  mealBuddy,
  creation,
  timestamps,
  businessId,
  instant,
  cascade,
} from "./columns.ts";
import { users } from "./users.ts";

export const cookbookType = mealBuddy.enum("cookbook_type", CookbookType);
// The owner must be a member by the end of the transaction.
export const cookbooks = mealBuddy.table(
  "cookbooks",
  {
    id: businessId("id").primaryKey(),
    family: text("name").notNull(),
    type: cookbookType().notNull().default(CookbookType.PERSONAL),
    ...timestamps(),
    ownerId: businessId("owner_id")
      .notNull()
      .references(() => users.id),
    revision: bigint({ mode: "number" }).notNull().default(0),
    stamp: businessId("stamp").notNull(),
  },
  (t): ForeignKeyBuilder[] => [
    foreignKey({
      columns: [t.id, t.ownerId],
      foreignColumns: [members.book, members.person],
    }),
  ],
);
export const members = mealBuddy.table(
  "cookbook_members",
  {
    book: businessId("cookbook_id")
      .notNull()
      .references(() => cookbooks.id, cascade),
    person: businessId("user_id")
      .notNull()
      .references(() => users.id, cascade),
    personal: boolean().notNull(),
    active: boolean().notNull(),
    joined: instant("joined_at")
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
export const invitations = mealBuddy.table("invitations", {
  digest: text().primaryKey(),
  book: businessId("cookbook_id").references(() => cookbooks.id, cascade),
  issuer: businessId("created_by")
    .notNull()
    .references(() => users.id, cascade),
  expires: instant("expires_at").notNull(),
  allowsSignup: boolean("allows_signup").notNull(),
  email: text(),
  ...creation(),
});

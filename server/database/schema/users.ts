import { UserRole } from "../../../shared/enums/user-role.enum.ts";
import { UserPermission } from "../../../shared/enums/user-permission.enum.ts";
import { text, primaryKey, unique } from "drizzle-orm/pg-core";
import {
  mealBuddy,
  creation,
  timestamps,
  businessId,
  cascade,
} from "./columns.ts";

export const roleEnum = mealBuddy.enum("user_role", UserRole);
export const permissionEnum = mealBuddy.enum("user_permission", UserPermission);
export const users = mealBuddy.table("users", {
  id: businessId("id").primaryKey(),
  name: text().notNull(),
  email: text().notNull(),
  role: roleEnum().notNull().default(UserRole.USER),
  ...timestamps(),
});
export const identities = mealBuddy.table(
  "user_identities",
  {
    provider: text().notNull(),
    ...creation(),
    subject: text("provider_user_id").notNull(),
    user: businessId("user_id")
      .notNull()
      .references(() => users.id, cascade),
  },
  (t) => [
    primaryKey({ columns: [t.provider, t.subject] }),
    unique().on(t.provider, t.user),
  ],
);
export const permissions = mealBuddy.table(
  "user_permissions",
  {
    user: businessId("user_id")
      .notNull()
      .references(() => users.id, cascade),
    permission: permissionEnum().notNull(),
    grantedBy: businessId("granted_by").references(() => users.id, {
      onDelete: "set null",
    }),
    ...creation(),
  },
  (t) => [primaryKey({ columns: [t.user, t.permission] })],
);

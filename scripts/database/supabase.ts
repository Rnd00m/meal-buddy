import { pgSchema, uuid, text, timestamp } from "drizzle-orm/pg-core";
import { and, isNotNull, sql } from "drizzle-orm";
import type { Db } from "../../server/database/client.ts";
import { ensure } from "../../server/errors.ts";

// Read-only adapter for the first account. Never part of the application migrations.
const authUsers = pgSchema("auth").table("users", {
  id: uuid().primaryKey(),
  email: text(),
  confirmed: timestamp("email_confirmed_at", { withTimezone: true }),
});
export async function confirmedAccount(db: Db, email: string) {
  const accounts = await db
    .select({ subject: authUsers.id, email: authUsers.email })
    .from(authUsers)
    .where(
      and(
        sql`lower(${authUsers.email})=lower(${email})`,
        isNotNull(authUsers.confirmed),
      ),
    );
  const account = accounts[0];
  ensure(
    accounts.length === 1 && account.email,
    "Un compte Supabase Auth unique avec adresse confirmée est requis.",
  );
  return {
    subject: account.subject,
    email: account.email,
    name: account.email.split("@")[0],
  };
}

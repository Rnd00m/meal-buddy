import { customType, timestamp } from "drizzle-orm/pg-core";
// PostgreSQL validates UUIDv7 at the domain boundary (including migrated data).
export const businessId = customType<{ data: string }>({
  dataType: () => "business_id",
});
export const instant = (name: string) =>
  timestamp(name, { withTimezone: true });
export const cascade = { onDelete: "cascade" } as const;

import { pgSchema, customType, timestamp } from "drizzle-orm/pg-core";
// PostgreSQL validates UUIDv7 at the domain boundary.
export const businessId = customType<{ data: string }>({
  dataType: () => "business_id",
});
export const instant = (name: string) =>
  timestamp(name, { withTimezone: true });
export const cascade = { onDelete: "cascade" } as const;

export const mealBuddy = pgSchema("meal_buddy");
export const creation = () => ({
  createdAt: instant("created_at").notNull().defaultNow(),
});
export const timestamps = () => ({
  ...creation(),
  updatedAt: instant("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

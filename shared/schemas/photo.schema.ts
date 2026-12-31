import { z } from "zod";

// Migrated photos keep their original keys, including legacy UUIDs.
export const photoKeySchema = z
  .string()
  .regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.webp$/);
export const removePhotosSchema = z.object({
  paths: z.array(photoKeySchema).min(1).max(1000),
});

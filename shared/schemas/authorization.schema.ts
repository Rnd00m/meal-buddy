import { z } from "zod";
import { UserRole } from "../enums/user-role.enum.ts";
import { UserPermission } from "../enums/user-permission.enum.ts";
export const roleInput = z.strictObject({ role: z.enum(UserRole) });
export const permissionInput = z.strictObject({ enabled: z.boolean() });
export const permissionName = z.enum(UserPermission);
export const accountAccess = z.object({
  id: z.uuidv7(),
  name: z.string(),
  email: z.string(),
  role: z.enum(UserRole),
  permissions: z.array(permissionName),
});
export type AccountAccess = z.infer<typeof accountAccess>;

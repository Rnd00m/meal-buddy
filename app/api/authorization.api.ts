import type { AccountAccess } from "@shared/schemas/authorization.schema";
import type { UserRole } from "@shared/enums/user-role.enum";
import type { UserPermission } from "@shared/enums/user-permission.enum";
import { request, mutate, queries } from "./client";

const path = "/admin/users";
export function accounts(viewer: string) {
  return queries.fetchQuery({
    queryKey: ["admin", viewer],
    gcTime: 0,
    queryFn: () => request<AccountAccess[]>(path),
  });
}
export function changeRole(user: string, role: UserRole) {
  return mutate(["role", user], () =>
    request<{ ok: true }>(path + "/" + user + "/role", "PUT", { role }),
  );
}
export function changePermission(
  user: string,
  permission: UserPermission,
  enabled: boolean,
) {
  return mutate(["permission", user, permission], () =>
    request<{ ok: true }>(
      path + "/" + user + "/permissions/" + permission,
      "PUT",
      { enabled },
    ),
  );
}

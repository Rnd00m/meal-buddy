import { mutate, request } from "./client";
export function shareRecipe(id: string, space: string, revoke = false) {
  return mutate([space, "share", id], () =>
    request<{ token?: string }>(
      "/recipes/" + id + "/share",
      revoke ? "DELETE" : "POST",
      undefined,
      space,
    ),
  );
}
export function importShared(token: string, space: string) {
  return mutate([space, "copy"], () =>
    request<{ id: string }>("/shares/import", "POST", { token }, space),
  );
}

import { mutate, request } from "./client";
export function deleteAccount(space: string) {
  return mutate([space, "delete-account"], () =>
    request<{ ok: true }>("/me", "DELETE", undefined, space),
  );
}

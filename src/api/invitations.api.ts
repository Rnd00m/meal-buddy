import { mutate, request, outcome } from "./client";
export function previewInvitation(token: string) {
  return outcome(
    mutate(["preview"], () =>
      request<{ name: string; canSignup: boolean } | null>(
        "/invitations/preview",
        "POST",
        { token },
      ),
    ),
  );
}
export function issueInvitation() {
  return outcome(
    mutate(["signup"], () =>
      request<string>("/invitations/signup", "POST", {}),
    ),
  );
}

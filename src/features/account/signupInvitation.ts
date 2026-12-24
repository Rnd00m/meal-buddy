import { ref } from "vue";
import { client } from "@/services/supabase";

const prefix = "#inscription/";
export const signupToken = ref("");

export function takeSignupLink() {
  if (!location.hash.startsWith(prefix)) return;
  const token = location.hash.slice(prefix.length);
  history.replaceState(null, "", location.pathname + location.search);
  return /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(token) ? token : "";
}

export async function issueSignupLink() {
  const { data, error } = await client().rpc("meal_issue_signup");
  if (error || !data)
    throw new Error(
      "Impossible de créer une invitation. Vérifiez vos droits et la connexion.",
    );
  return location.origin + "/" + prefix + data;
}

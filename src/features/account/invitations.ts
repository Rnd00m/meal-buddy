import { ref } from "vue";
import { client } from "@/services/supabase";

const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/;
export const familyInvite = ref<{
  code: string;
  name: string;
  canSignup: boolean;
}>();
export function familyCode(value: string) {
  const code = value
    .trim()
    .split("#")
    .pop()!
    .replace(/^famille\//, "");
  return uuid.test(code) ? code : "";
}
export async function previewFamily(code: string) {
  if (!code) throw new Error("Lien familial invalide.");
  const { data, error } = await client().rpc("meal_family_preview", {
    token: code,
  });
  if (error)
    throw new Error(
      "Impossible de vérifier l’invitation familiale. Vérifiez votre connexion.",
    );
  if (!data)
    throw new Error("Invitation familiale invalide, expirée ou déjà utilisée.");
  return {
    code,
    name: typeof data === "string" ? data : data.name,
    canSignup: data.canSignup === true,
  };
}

const prefix = "#inscription/";
export const signupToken = ref("");

export function takeSignupLink() {
  if (!location.hash.startsWith(prefix)) return;
  const token = location.hash.slice(prefix.length);
  history.replaceState(null, "", location.pathname + location.search);
  return uuid.test(token) ? token : "";
}

export async function issueSignupLink() {
  const { data, error } = await client().rpc("meal_issue_signup");
  if (error || !data)
    throw new Error(
      "Impossible de créer une invitation. Vérifiez vos droits et la connexion.",
    );
  return location.origin + "/" + prefix + data;
}

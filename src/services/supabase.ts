import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
// Keep the default Supabase key so installed clients retain their sessions.
const storageKey = url
  ? "sb-" + new URL(url).hostname.split(".")[0] + "-auth-token"
  : "";
export const supabase =
  url && key ? createClient(url, key, { auth: { storageKey } }) : null;

// Only select the local cache. Supabase still authenticates every server request.
// getSession may need a network refresh when reopening the app hours later.
export function offlineIdentity() {
  if (!supabase) return;
  try {
    const user = JSON.parse(localStorage.getItem(storageKey) ?? "null")?.user;
    if (typeof user?.id === "string" && typeof user.email === "string")
      return { id: user.id, email: user.email };
  } catch {
    return;
  }
}

export function client() {
  if (!supabase)
    throw new Error(
      "Complétez la configuration Supabase dans .env.local et redémarrez l’application.",
    );
  return supabase;
}

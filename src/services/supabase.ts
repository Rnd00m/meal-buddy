import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
export const supabase = url && key ? createClient(url, key) : null;

export function client() {
  if (!supabase)
    throw new Error(
      "Complétez la configuration Supabase dans .env.local et redémarrez l’application.",
    );
  return supabase;
}

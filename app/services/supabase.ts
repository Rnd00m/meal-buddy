import { ref } from "vue";
import type { SupabaseClient } from "@supabase/supabase-js";
export const recovering = ref(false);

export let supabase: SupabaseClient | null = null;
export function bindSupabase(client: SupabaseClient) {
  supabase = client;
}

export function client() {
  if (!supabase)
    throw new Error(
      "Complétez la configuration Supabase dans .env.local et redémarrez l’application.",
    );
  return supabase;
}

export async function authorization() {
  const { data } = await client().auth.getSession();
  const headers = new Headers();
  if (data.session)
    headers.set("Authorization", "Bearer " + data.session.access_token);
  return headers;
}

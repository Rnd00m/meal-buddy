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
export function subscribeToCookbook(
  uid: string,
  run: number,
  receive: (signal?: string) => void,
  failed: (message: string) => void,
) {
  if (import.meta.env.VITE_REALTIME !== "true") {
    const timer = window.setInterval(() => {
      if (!document.hidden && navigator.onLine) receive();
    }, 30000);
    return () => window.clearInterval(timer);
  }
  const channel = client()
    .channel("cookbook:" + uid + ":" + run)
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "meal_signals",
        filter: "user_id=eq." + uid,
      },
      (event) => receive(event.new.stamp),
    )
    .subscribe((status) => {
      if (status === "SUBSCRIBED") receive();
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT")
        failed("Temps réel interrompu. Reconnexion en cours…");
    });
  return () => {
    void client().removeChannel(channel);
  };
}

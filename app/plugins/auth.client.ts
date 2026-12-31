import { bindSupabase } from "@/services/supabase";

export default defineNuxtPlugin({
  dependsOn: ["supabase"],
  setup() {
    const { url, key } = useRuntimeConfig().public.supabase;
    if (url !== "https://unconfigured.invalid" && key !== "unconfigured") {
      bindSupabase(useSupabaseClient());
    }
  },
});

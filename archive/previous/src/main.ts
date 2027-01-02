import { createApp } from "vue";
import { VueQueryPlugin } from "@tanstack/vue-query";
import { queries } from "./api/client";
import PrimeVue from "primevue/config";
import { mealBuddyTheme } from "@/styles/theme";
import ToastService from "primevue/toastservice";
import ConfirmationService from "primevue/confirmationservice";
import Button from "primevue/button";
import AppModal from "@/components/AppModal.vue";
import "@fontsource-variable/dm-sans";
import "@fontsource/fraunces/600.css";
import "@/styles/index.css";
import App from "./App.vue";
import { bindSupabase } from "./services/supabase";
import { createClient } from "@supabase/supabase-js";
// Vite entry point used only by the legacy browser fixtures.
const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } =
  import.meta.env;
if (url && key) bindSupabase(createClient(url, key));
createApp(App)
  .use(VueQueryPlugin, { queryClient: queries })
  .use(PrimeVue, {
    license: import.meta.env.VITE_PRIMEUI_LICENSE_KEY?.trim() || undefined,
    locale: {
      emptyMessage: "Aucune option disponible",
      emptyFilterMessage: "Aucun résultat",
      aria: {
        close: "Fermer",
        showPassword: "Afficher le mot de passe",
        hidePassword: "Masquer le mot de passe",
      },
    },
    theme: { preset: mealBuddyTheme, options: { darkModeSelector: ".dark" } },
  })
  .use(ToastService)
  .use(ConfirmationService)
  .component("PButton", Button)
  .component("Modal", AppModal)
  .mount("#app");

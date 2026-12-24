import { definePreset } from "@primeuix/themes";
import Aura from "@primeuix/themes/aura";

export const mealBuddyTheme = definePreset(Aura, {
  semantic: {
    primary: {
      50: "#fff5ef",
      100: "#ffe6d6",
      200: "#ffccb0",
      300: "#ffa47d",
      400: "#f77a50",
      500: "#df582e",
      600: "#c84923",
      700: "#a83818",
      800: "#872e18",
      900: "#6d2919",
      950: "#3d120a",
    },
    surface: {
      600: "light-dark({slate.600}, #526760)",
      700: "light-dark({slate.700}, #3b5049)",
      800: "light-dark({slate.800}, #2a3b35)",
      900: "light-dark({slate.900}, #1c2925)",
      950: "light-dark({slate.950}, #121a18)",
    },
    text: {
      color: "light-dark(#203e34, #e9f2ed)",
      hoverColor: "light-dark(#204d3d, #abdfc8)",
      mutedColor: "light-dark(#67736a, #afc2b9)",
    },
    formField: {
      color: "{text.color}",
      placeholderColor: "{text.muted.color}",
      borderColor: "light-dark(#dcded8, #476057)",
      borderRadius: "12px",
      hoverBorderColor: "{primary.400}",
    },
    list: {
      option: { focusBackground: "light-dark(#faf9f5, #2a3b35)" },
    },
  },
  components: {
    toast: {
      root: { width: "min(22rem, calc(100vw - 24px))", borderRadius: "14px" },
      success: {
        color: "{text.hover.color}",
        background: "light-dark(#eef6ef, #1b362b)",
        borderColor: "light-dark(#c5dfca, #3c6853)",
      },
    },
    button: {
      text: {
        primary: {
          color: "{text.hover.color}",
          hoverBackground: "light-dark(#e8f1e9, #2c463d)",
          activeBackground: "light-dark(#d9e8dd, #385649)",
        },
      },
    },
  },
});

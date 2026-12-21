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
    text: {
      color: "#203e34",
      hoverColor: "#204d3d",
      mutedColor: "#67736a",
    },
    formField: {
      color: "{text.color}",
      placeholderColor: "{text.muted.color}",
      borderColor: "#dcded8",
      borderRadius: "12px",
      hoverBorderColor: "{primary.400}",
    },
    list: {
      option: { focusBackground: "#faf9f5" },
    },
  },
  components: {
    toast: {
      root: { width: "min(22rem, calc(100vw - 24px))", borderRadius: "14px" },
      success: {
        color: "{text.hover.color}",
        background: "#eef6ef",
        borderColor: "#c5dfca",
      },
    },
    button: {
      text: {
        primary: {
          color: "{text.hover.color}",
          hoverBackground: "#e8f1e9",
          activeBackground: "#d9e8dd",
        },
      },
    },
  },
});

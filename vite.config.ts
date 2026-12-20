import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";
export default defineConfig({
  plugins: [vue()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: "theme", test: /@primeuix[\\/]themes[\\/]/ }],
        },
      },
    },
  },
  server: {
    fs: { deny: ["**/.env*", "**/.git/**", "**/*.sqlite*", "**/server/**"] },
  },
});

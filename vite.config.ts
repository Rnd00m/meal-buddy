import { fileURLToPath } from "node:url";
import { VitePWA } from "vite-plugin-pwa";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";
const clientConfig = defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "@shared": fileURLToPath(new URL("./shared", import.meta.url)),
    },
  },
  plugins: [
    vue(),
    VitePWA({
      injectRegister: "script-defer",
      manifest: {
        id: "/",
        name: "Meal Buddy",
        short_name: "Meal Buddy",
        description: "Recettes, menus et listes de courses en famille",
        lang: "fr",
        theme_color: "#faf9f5",
        background_color: "#faf9f5",
        display: "standalone",
        start_url: "/",
        scope: "/",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
          {
            src: "/icon-maskable.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{html,js,css,woff2,svg,png,webmanifest}"],
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: {
    rolldownOptions: {
      input: ["index.html", "repair.html"],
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

export default defineConfig(({ isSsrBuild }) =>
  isSsrBuild
    ? { publicDir: false, build: { target: "node24", outDir: "dist-server" } }
    : clientConfig,
);

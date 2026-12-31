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
        clientsClaim: true,
        globPatterns: ["**/*.{html,js,css,woff2,svg,png,webmanifest}"],
        // Download the local OCR engine only for people who scan a recipe.
        globIgnores: ["**/worker.min-*.js", "**/tesseract-core-*.js"],
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin &&
              /^\/assets\/(?:worker\.min-|tesseract-core-|ocr-)/.test(
                url.pathname,
              ),
            handler: "CacheFirst",
            options: {
              cacheName: "meal-buddy-ocr",
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 6 },
            },
          },
        ],
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: {
    rolldownOptions: {
      input: ["index.html", "repair.html"],
      output: {
        // Tesseract appends the language filename to langPath.
        assetFileNames: ({ names }) =>
          names.includes("fra.traineddata.gz")
            ? "assets/ocr-[hash]/fra.traineddata.gz"
            : "assets/[name]-[hash][extname]",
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

import type { ModuleOptions } from "@vite-pwa/nuxt";
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { defineNuxtConfig } from "nuxt/config";
import docs from "./server/local-docs.ts";
import { fileURLToPath } from "node:url";
const dir = (name: string) => fileURLToPath(new URL(name, import.meta.url));
// Load the same local settings for Nitro and the Vite client. Shell variables
// take precedence, including the isolated endpoints used by browser tests.
const localEnv = dir("./.env.local");
if (process.env.NODE_ENV === "development" && existsSync(localEnv)) {
  loadEnvFile(localEnv);
}
const pwa: Partial<ModuleOptions> = {
  registerType: "prompt",
  manifest: {
    name: "Meal Buddy",
    short_name: "Meal Buddy",
    start_url: "/",
    display: "standalone",
    theme_color: "#faf9f5",
    background_color: "#faf9f5",
    icons: [192, 512].map((size) => ({
      src: "/icon-" + size + ".png",
      sizes: size + "x" + size,
      type: "image/png",
    })),
  },
  generateSW: {
    globStrict: false,
    clientsClaim: true,
    navigateFallback: "/",
    navigateFallbackAllowlist: [/^\/$/],
    globPatterns: ["**/*.{html,js,css,woff2,svg,png}"],
    globIgnores: [
      "**/*tesseract*",
      "**/*traineddata*",
      "**/share/**",
      "**/api/**",
      "**/*worker.min*",
    ],
  },
};
export default defineNuxtConfig({
  compatibilityDate: "2026-01-01",
  devtools: { enabled: false },
  modules: [
    ["@vite-pwa/nuxt", pwa],
    [
      "@nuxtjs/supabase",
      {
        types: false,
        redirect: false,
        useSsrCookies: false,
        // A build without credentials still serves the offline demo.
        url:
          process.env.NUXT_PUBLIC_SUPABASE_URL?.trim() ||
          process.env.VITE_SUPABASE_URL?.trim() ||
          "https://unconfigured.invalid",
        key:
          process.env.NUXT_PUBLIC_SUPABASE_KEY?.trim() ||
          process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ||
          "unconfigured",
      },
    ],
  ],
  alias: { "@": dir("./src"), "@shared": dir("./shared") },
  routeRules: { "/": { ssr: false, prerender: true } },
  app: {
    head: {
      title: "Meal Buddy · Carnet de recettes",
      htmlAttrs: { lang: "fr" },
      viewport: "width=device-width, initial-scale=1, viewport-fit=cover",
      meta: [{ name: "theme-color", content: "#faf9f5" }],
      link: [{ rel: "apple-touch-icon", href: "/apple-touch-icon.png" }],
    },
  },
  typescript: { strict: true },
  nitro: { devHandlers: [{ route: "/api/docs", handler: docs }] },
  vite: {
    server: {
      fs: { deny: ["**/.env*", "**/.git/**", "**/server/**", "**/scripts/**"] },
    },
  },
});

import { AppPreset } from './app/theme'

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  runtimeConfig: {
    public: {
      PRIMEUI_LICENSE: ''
    }
  },
  css: [
    '@fontsource/fraunces/400.css',
    '@fontsource/fraunces/600.css',
    '@fontsource/fraunces/700.css',
    '@fontsource/nunito-sans/400.css',
    '@fontsource/nunito-sans/600.css',
    '@fontsource/nunito-sans/700.css',
    '~/assets/css/main.css'
  ],
  modules: ['@primevue/nuxt-module', '@nuxt/eslint'],
  primevue: {
    options: {
      theme: {
        preset: AppPreset,
        options: {
          prefix: 'p',
          darkModeSelector: '.p-dark',
          cssLayer: false
        }
      }
    }
  }
})

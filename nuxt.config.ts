export default defineNuxtConfig({
  compatibilityDate: "2026-01-01",
  devtools: { enabled: false },
  css: ["~/assets/main.css"],
  typescript: { strict: true },
  runtimeConfig: {
    dataMode: "demo",
    supabaseUrl: "",
    supabaseAnonKey: "",
    geminiApiKey: "",
    geminiModel: "",
    public: { title: "Dental Visit Coordinator" },
  },
  app: {
    head: {
      title: "Dental Visit Coordinator",
      meta: [
        {
          name: "description",
          content: "Synthetic dental visit preparation and scheduling demo.",
        },
      ],
    },
  },
});

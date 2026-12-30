import { defineConfig, devices } from "@playwright/test";

/** Tests dans un vrai navigateur, avec les fausses réponses : ni backend, ni modèle à lancer. */
export default defineConfig({
  testDir: "e2e",
  outputDir: "node_modules/.cache/playwright",
  fullyParallel: true,
  reporter: "list",
  use: { baseURL: "http://localhost:5174", locale: "fr-FR", trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npx vite --mode simulation --port 5174",
    url: "http://localhost:5174",
    reuseExistingServer: true,
  },
});

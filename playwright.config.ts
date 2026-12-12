import { defineConfig, devices } from "@playwright/test";

/**
 * Tests de bout en bout : le parcours complet du client, sur ordinateur et sur téléphone.
 * Le site de test est lancé sur son propre port (3100), en simulation forcée : les tests paient depuis ce PC,
 * ils ne doivent donc jamais tomber sur un serveur où Magi-2 (payant) est activé.
 */
const PORT = 3100;
export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  timeout: 120_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [
    { name: "ordinateur", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "telephone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: `npm run dev -- -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 180_000,
    // Les variables du processus priment sur .env.local : aucun fournisseur payant, quoi qu'il contienne.
    env: { GENERATION_PROVIDER: "mock", VIDEO_GENERATION_PROVIDER: "mock", ALLOW_PAID_GENERATION: "false", GENERATION_BUDGET_USD: "0", PAYMENT_PROVIDER: "mock", EMAIL_PROVIDER: "mock" },
  },
});

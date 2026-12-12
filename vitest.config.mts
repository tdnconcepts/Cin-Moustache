import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    // Chaque fichier de test travaille sur sa propre base temporaire (voir tests/setup.ts).
    setupFiles: ["tests/setup.ts"],
    pool: "forks",
    testTimeout: 20_000,
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      // « server-only » n'a de sens que dans Next.js : neutralisé pour les tests.
      "server-only": path.resolve(import.meta.dirname, "tests/empty.ts"),
    },
  },
});

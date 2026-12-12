import "server-only";
import path from "node:path";

/**
 * Lecture centralisée de la configuration. Aucune valeur secrète n'est écrite dans le code :
 * tout vient de l'environnement (.env.local en développement, variables du service en production).
 */
const isProd = process.env.NODE_ENV === "production";

function int(name: string, fallback: number): number {
  const raw = process.env[name];
  const n = raw === undefined ? NaN : Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

export const env = {
  isProd,
  appUrl: (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  dataDir: path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.DATA_DIR ?? "data"),

  /** Fournisseurs. « mock » partout par défaut : zéro dépense tant que rien n'est changé volontairement. */
  generationProvider: process.env.GENERATION_PROVIDER ?? "mock",
  /** Fournisseur du film (par défaut le même que l'aperçu). Ex. : "magi2" pour Magi-2 via fal.ai. */
  videoGenerationProvider: process.env.VIDEO_GENERATION_PROVIDER ?? process.env.GENERATION_PROVIDER ?? "mock",
  /**
   * Qui peut déclencher un VRAI film payant tant que le paiement est simulé :
   * "local" (défaut) = seulement les commandes payées depuis ce PC (pas via le tunnel) ; "all" = tout le monde.
   */
  paidGenerationScope: process.env.PAID_GENERATION_SCOPE === "all" ? "all" : "local",
  /** Double verrou : un fournisseur payant n'est utilisable que si cette variable vaut exactement "true". */
  allowPaidGeneration: process.env.ALLOW_PAID_GENERATION === "true",
  paymentProvider: process.env.PAYMENT_PROVIDER ?? "mock",
  emailProvider: process.env.EMAIL_PROVIDER ?? "mock",

  /** Réglages par défaut de la simulation (modifiables ensuite depuis /admin). */
  mockImageLatencyMs: int("MOCK_IMAGE_LATENCY_MS", 7000),
  mockVideoLatencyMs: int("MOCK_VIDEO_LATENCY_MS", 22000),
  mockFailureRate: Math.min(1, Math.max(0, Number(process.env.MOCK_FAILURE_RATE ?? 0) || 0)),

  adminPassword: process.env.ADMIN_PASSWORD ?? "",
  sessionSecret: process.env.SESSION_SECRET ?? "",
};

/** Mot de passe et secret utilisés uniquement en développement si .env.local est absent. */
export const DEV_ADMIN_PASSWORD = "mypetmovie-dev";
export const DEV_SESSION_SECRET = "dev-only-secret-not-for-production";

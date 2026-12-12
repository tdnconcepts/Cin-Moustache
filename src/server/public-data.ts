import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { getCatalog } from "./templates";
import { getPricing, publicAnimalCount } from "./settings";
import { resolveGenerationProvider } from "./providers/generation";
import { resolvePaymentProvider } from "./providers/payment";
import { resolveEmailProvider } from "./providers/email";

/**
 * Données publiques mises en cache pour les pages vitrines (accueil).
 * L'administration invalide l'étiquette "catalog" à chaque modification d'aventure ou de prix.
 */
export async function loadPublicCatalog(locale: string) {
  "use cache";
  cacheTag("catalog");
  cacheLife("hours");
  // animalCount : vrai compteur, null tant que le seuil d'affichage n'est pas atteint (rafraîchi avec le cache, toutes les heures).
  return { catalog: getCatalog(locale), pricing: getPricing(), animalCount: publicAnimalCount() };
}

export async function currentYear() {
  "use cache";
  cacheLife("days");
  return new Date().getFullYear();
}

/** Vrai tant qu'au moins un service (génération, paiement, e-mail) est simulé. */
export function isSimulatedMode(): boolean {
  return resolveGenerationProvider().simulated || resolvePaymentProvider().test || resolveEmailProvider().simulated;
}

/** Langues du site. Pour en ajouter une : l'ajouter ici et créer messages/<locale>.json. */
export const LOCALES = ["fr"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "fr";

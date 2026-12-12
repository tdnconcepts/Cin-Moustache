import type { Species, TemplateView } from "./types";

/** Une aventure convient-elle à ce groupe d'animaux ? Même règle côté serveur et côté interface. */
export function isCompatible(
  t: Pick<TemplateView, "species" | "minAnimals" | "maxAnimals">,
  animals: { species: Species }[]
): boolean {
  if (animals.length < t.minAnimals || animals.length > t.maxAnimals) return false;
  return animals.every((a) => t.species.includes(a.species));
}

/**
 * Affiche d'illustration (example.webp) : image photoréaliste créée pour présenter le service, qui ne vient
 * d'aucune commande. Elle porte l'étiquette « Illustration » ; l'affiche dessinée reste « Visuel provisoire ».
 */
export const isIllustration = (url: string | null | undefined): boolean => /\/example\.webp$/.test(url ?? "");

/** Clip dessiné d'origine : il n'accompagne pas une affiche d'illustration (deux styles sans rapport). */
export const isDrawnClip = (url: string | null | undefined): boolean => /^\/media\/templates\/[a-z0-9-]+\/preview\.mp4$/.test(url ?? "");

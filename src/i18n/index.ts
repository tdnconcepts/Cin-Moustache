import fr from "../../messages/fr.json";
import { DEFAULT_LOCALE, LOCALES, type Locale } from "./config";

/**
 * Internationalisation volontairement minimale et sans dépendance.
 * Tous les textes vivent dans messages/<locale>.json ; le code n'en contient aucun.
 * `t("home.hero.title")` lit une clé pointée, `{nom}` est remplacé par les variables.
 */
export type Messages = typeof fr;
const ALL: Record<Locale, Messages> = { fr };

export function resolveLocale(input?: string | null): Locale {
  return (LOCALES as readonly string[]).includes(input ?? "") ? (input as Locale) : DEFAULT_LOCALE;
}

export function getMessages(locale?: string | null): Messages {
  return ALL[resolveLocale(locale)];
}

export type Vars = Record<string, string | number>;
export type TFunction = (key: string, vars?: Vars) => string;

export function createT(messages: unknown): TFunction {
  return (key, vars) => {
    let node: unknown = messages;
    for (const part of key.split(".")) {
      node = node && typeof node === "object" ? (node as Record<string, unknown>)[part] : undefined;
    }
    if (typeof node !== "string") return key;
    return vars ? node.replace(/\{(\w+)\}/g, (m, name) => (name in vars ? String(vars[name]) : m)) : node;
  };
}

/** Lit une valeur structurée (liste, objet) du dictionnaire. */
export function getNode<T>(messages: unknown, key: string): T {
  let node: unknown = messages;
  for (const part of key.split(".")) {
    node = node && typeof node === "object" ? (node as Record<string, unknown>)[part] : undefined;
  }
  return node as T;
}

export function formatPrice(cents: number, currency: string, locale: string = DEFAULT_LOCALE): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(cents / 100);
}

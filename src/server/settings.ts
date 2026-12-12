import "server-only";
import { db } from "./db";
import { env } from "./env";
import type { PricingView } from "@/lib/types";

/**
 * Réglages modifiables depuis l'administration (prix, simulation, catégories).
 * Stockés en base ; les valeurs par défaut viennent de l'environnement ou d'ici.
 */

export interface MockSettings {
  imageLatencyMs: number;
  videoLatencyMs: number;
  /** Probabilité d'échec simulé, entre 0 et 1. */
  failureRate: number;
  /** Force l'échec du prochain job de ce type (se désarme après usage). */
  forceNextFailure: { preview_image: boolean; video: boolean };
}

export interface CategorySetting {
  id: string;
  labels: Record<string, string>;
}

function read<T>(key: string): T | undefined {
  const row = db().prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | undefined;
  return row ? (JSON.parse(row.value) as T) : undefined;
}

function write(key: string, value: unknown) {
  db()
    .prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(key, JSON.stringify(value));
}

/** PRIX DE TEST — non définitifs. À ajuster dans /admin avant tout lancement. */
const DEFAULT_PRICING: PricingView = { currency: "EUR", videoCents: 990, upgrade4kCents: 490, isTestPricing: true };

export function getPricing(): PricingView {
  return { ...DEFAULT_PRICING, ...read<Partial<PricingView>>("pricing") };
}

export function setPricing(input: Partial<PricingView>): PricingView {
  const next = { ...getPricing() };
  if (typeof input.currency === "string" && /^[A-Z]{3}$/.test(input.currency)) next.currency = input.currency;
  for (const k of ["videoCents", "upgrade4kCents"] as const) {
    const v = input[k];
    if (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 1_000_000) next[k] = v;
  }
  if (typeof input.isTestPricing === "boolean") next.isTestPricing = input.isTestPricing;
  write("pricing", next);
  return next;
}

export function getMockSettings(): MockSettings {
  const saved = read<Partial<MockSettings>>("mock") ?? {};
  return {
    imageLatencyMs: saved.imageLatencyMs ?? env.mockImageLatencyMs,
    videoLatencyMs: saved.videoLatencyMs ?? env.mockVideoLatencyMs,
    failureRate: saved.failureRate ?? env.mockFailureRate,
    forceNextFailure: { preview_image: false, video: false, ...saved.forceNextFailure },
  };
}

export function setMockSettings(input: Partial<MockSettings>): MockSettings {
  const next = getMockSettings();
  const ms = (v: unknown) => (typeof v === "number" && v >= 0 && v <= 600_000 ? Math.round(v) : undefined);
  next.imageLatencyMs = ms(input.imageLatencyMs) ?? next.imageLatencyMs;
  next.videoLatencyMs = ms(input.videoLatencyMs) ?? next.videoLatencyMs;
  if (typeof input.failureRate === "number" && input.failureRate >= 0 && input.failureRate <= 1)
    next.failureRate = input.failureRate;
  if (input.forceNextFailure) {
    next.forceNextFailure = {
      preview_image: Boolean(input.forceNextFailure.preview_image),
      video: Boolean(input.forceNextFailure.video),
    };
  }
  write("mock", next);
  return next;
}

/**
 * Garde-fous avant ouverture au public. VALEURS PAR DÉFAUT PROVISOIRES, à valider par le propriétaire
 * (modifiables dans /admin → Réglages). « Par adresse » = par adresse réseau du visiteur ;
 * « par appareil » = par navigateur (cookie).
 */
export interface LimitSettings {
  /** Nouvelles créations commencées, par adresse et par heure. */
  ordersPerHour: number;
  /** Photos envoyées, par adresse et par heure. */
  uploadsPerHour: number;
  /** Aperçus gratuits par appareil et par jour. */
  previewsPerDeviceDay: number;
  /** Aperçus gratuits par adresse et par jour (plus large : une famille ou un bureau partagent une adresse). */
  previewsPerAddressDay: number;
  /** Nombre maximal d'essais de génération (le premier compris) pour un aperçu ou un film. */
  maxGenerationAttempts: number;
  /** Les créations non payées et leurs photos sont supprimées après ce nombre de jours sans activité. */
  unpaidRetentionDays: number;
  /** Le compteur d'animaux n'apparaît sur l'accueil qu'à partir de ce nombre (0 = toujours affiché). */
  counterMinAnimals: number;
}

export const DEFAULT_LIMITS: LimitSettings = {
  ordersPerHour: 30,
  uploadsPerHour: 120,
  previewsPerDeviceDay: 3,
  previewsPerAddressDay: 20,
  maxGenerationAttempts: 3,
  unpaidRetentionDays: 7,
  counterMinAnimals: 0, // choix du propriétaire : le vrai chiffre est affiché dès le départ, même à 0
};

const LIMIT_RANGES: Record<keyof LimitSettings, [min: number, max: number]> = {
  ordersPerHour: [1, 10_000],
  uploadsPerHour: [1, 100_000],
  previewsPerDeviceDay: [1, 10_000],
  previewsPerAddressDay: [1, 100_000],
  maxGenerationAttempts: [1, 20],
  unpaidRetentionDays: [1, 365],
  counterMinAnimals: [0, 10_000_000],
};

export function getLimits(): LimitSettings {
  return { ...DEFAULT_LIMITS, ...read<Partial<LimitSettings>>("limits") };
}

export function setLimits(input: Partial<LimitSettings>): LimitSettings {
  const next = getLimits();
  for (const key of Object.keys(LIMIT_RANGES) as (keyof LimitSettings)[]) {
    const v = input[key];
    const [min, max] = LIMIT_RANGES[key];
    if (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max) next[key] = v;
  }
  write("limits", next);
  return next;
}

// ───────────────────────── compteur d'animaux ─────────────────────────

/**
 * Compteur public « N animaux sont déjà passés devant la caméra ».
 * RÈGLE : c'est un vrai chiffre. Il n'augmente que lorsqu'un aperçu issu d'une vraie génération est prêt
 * (les simulations et les tests ne comptent pas), et aucun écran ne permet de le modifier à la main.
 * Il est cumulatif : la suppression d'une création (ménage, demande du client) ne le fait pas baisser.
 */
export function getAnimalCount(): number {
  return Number(read<number>("animal_count") ?? 0) || 0;
}

export function addToAnimalCount(animals: number) {
  if (!Number.isInteger(animals) || animals <= 0) return;
  db()
    .prepare("INSERT INTO settings (key, value) VALUES ('animal_count', ?) ON CONFLICT(key) DO UPDATE SET value = CAST(CAST(value AS INTEGER) + ? AS TEXT)")
    .run(String(animals), animals);
}

/** Le chiffre à afficher sur le site, ou null tant que le seuil n'est pas atteint. */
export function publicAnimalCount(): number | null {
  const count = getAnimalCount();
  return count >= getLimits().counterMinAnimals ? count : null;
}

export function getCategories(): CategorySetting[] {
  return read<CategorySetting[]>("categories") ?? [];
}

export function setCategories(list: CategorySetting[]) {
  write("categories", list);
}

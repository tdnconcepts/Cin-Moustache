/**
 * Moteur de coûts et de rentabilité — code pur, partagé par le navigateur et le serveur.
 * Toutes les hypothèses viennent de FinanceAssumptions (modifiables dans Finances) et du catalogue de modèles.
 * Les montants sont des euros (nombres décimaux) ; « théorique » = calculé depuis les prix publics des API.
 */
import { generatedSeconds, type Recipe } from "./recipe";

export interface ModelEntry {
  id: string;
  label: string;
  kind: string;
  methods: string[];
  inputs?: string[];
  magnificFree: "verified" | "unverified" | "no" | "n/a" | string;
  magnificNotes?: string;
  api: { usdPerImage?: number; usdPerSecond?: Record<string, number>; resolution?: string; provider?: string };
  priceSources: string[];
}

export interface FinanceAssumptions {
  eurPerUsd: number;
  /** Prix de vente TTC du film ; null = prix réglé dans Paramètres > Tarifs. */
  priceEurTtc: number | null;
  vatRate: number;
  stripe: { percent: number; fixedEur: number };
  previewConversion: number;
  previewImages: number;
  previewAttempts: number;
  attempts: { image: number; video: number };
  refundRate: number;
  perOrderEur: { assembly: number; storage: number; delivery: number; email: number };
  monthly: { hostingEur: number; toolsEur: number; ordersPerMonth: number };
  defaultModels: { image: string; video: string; videoResolution: string };
  sources: Record<string, string>;
}

export const isVideoModel = (m: ModelEntry) => Boolean(m.api.usdPerSecond);
export const isImageModel = (m: ModelEntry) => m.api.usdPerImage != null;

/** Prix par seconde d'un modèle vidéo à une résolution (sinon la plus proche disponible). */
export function videoUsdPerSecond(m: ModelEntry | undefined, resolution: string): number | null {
  const prices = m?.api.usdPerSecond;
  if (!prices) return null;
  if (prices[resolution] != null) return prices[resolution];
  const keys = Object.keys(prices);
  return keys.length ? prices[keys[keys.length - 1]] : null;
}

export interface RecipeCost {
  /** Coût de génération d'un film (régénérations comprises), en euros. */
  imagesEur: number;
  videoEur: number;
  /** Coût des aperçus gratuits ramené à une commande payée. */
  previewEur: number;
  fixedEur: number;
  totalEur: number;
  generatedSeconds: number;
  missing: string[];
  lines: { segment: string; step: string; model: string; eur: number; basis: string }[];
}

/** Coût théorique d'une commande finalisée pour une recette donnée. */
export function recipeCost(recipe: Recipe, models: ModelEntry[], a: FinanceAssumptions, opts: { conversion?: number } = {}): RecipeCost {
  const byId = new Map(models.map((m) => [m.id, m]));
  const fx = a.eurPerUsd;
  const att = recipe.attempts ?? a.attempts;
  const lines: RecipeCost["lines"] = [];
  const missing: string[] = [];
  let images = 0, video = 0;
  let previewImageUsd: number | null = null;
  for (const seg of recipe.segments) {
    if (seg.kind !== "generated") continue;
    if (seg.image) {
      const m = byId.get(seg.image.model);
      const usd = m?.api.usdPerImage;
      if (usd == null) missing.push(`${seg.name} : prix image inconnu (${seg.image.model})`);
      else {
        const eur = usd * att.image * fx;
        images += eur;
        previewImageUsd ??= usd;
        lines.push({ segment: seg.name, step: "image", model: m!.label, eur, basis: `${att.image} essai(s) × ${usd} $` });
      }
    }
    const vm = byId.get(seg.video.model);
    const perSec = videoUsdPerSecond(vm, seg.video.resolution);
    if (perSec == null) missing.push(`${seg.name} : prix vidéo inconnu (${seg.video.model})`);
    else {
      const eur = seg.seconds * perSec * att.video * fx;
      video += eur;
      lines.push({ segment: seg.name, step: "vidéo", model: vm!.label, eur, basis: `${seg.seconds} s × ${perSec} $/s × ${att.video} essai(s)` });
    }
  }
  // Aperçu gratuit : image(s) produites pour chaque visiteur, payeur ou non.
  const conv = Math.max(0.001, opts.conversion ?? a.previewConversion);
  const prevUsd = previewImageUsd ?? byId.get(a.defaultModels.image)?.api.usdPerImage ?? 0;
  const previewEur = (a.previewImages * a.previewAttempts * prevUsd * fx) / conv;
  const p = a.perOrderEur;
  const fixedEur = p.assembly + p.storage + p.delivery + p.email;
  return {
    imagesEur: images, videoEur: video, previewEur, fixedEur,
    totalEur: images + video + previewEur + fixedEur,
    generatedSeconds: generatedSeconds(recipe), missing, lines,
  };
}

export interface UnitEconomics {
  priceTtc: number;
  vat: number;
  priceHt: number;
  stripeFee: number;
  refunds: number;
  generation: number;
  hostingPerOrder: number;
  margin: number;
  marginRate: number;
}

/** Compte de résultat d'une commande : prix TTC → TVA → frais de paiement → remboursements → coûts → marge. */
export function unitEconomics(priceTtc: number, generationEur: number, a: FinanceAssumptions): UnitEconomics {
  const priceHt = priceTtc / (1 + a.vatRate);
  const vat = priceTtc - priceHt;
  const stripeFee = priceTtc * a.stripe.percent + a.stripe.fixedEur; // frais calculés sur le montant encaissé (TTC)
  const refunds = priceHt * a.refundRate; // remboursements : chiffre d'affaires perdu (le coût de génération reste)
  const hostingPerOrder = a.monthly.ordersPerMonth > 0 ? (a.monthly.hostingEur + a.monthly.toolsEur) / a.monthly.ordersPerMonth : 0;
  const margin = priceHt - stripeFee - refunds - generationEur - hostingPerOrder;
  return { priceTtc, vat, priceHt, stripeFee, refunds, generation: generationEur, hostingPerOrder, margin, marginRate: priceHt > 0 ? margin / priceHt : 0 };
}

/** Projection mensuelle simple. */
export function monthlyProjection(priceTtc: number, generationEur: number, a: FinanceAssumptions) {
  const u = unitEconomics(priceTtc, generationEur, a);
  const n = a.monthly.ordersPerMonth;
  return {
    orders: n,
    revenueTtc: n * priceTtc,
    revenueHt: n * u.priceHt,
    vat: n * u.vat,
    stripe: n * u.stripeFee,
    refunds: n * u.refunds,
    generation: n * u.generation,
    fixed: a.monthly.hostingEur + a.monthly.toolsEur,
    margin: n * (u.priceHt - u.stripeFee - u.refunds - u.generation) - (a.monthly.hostingEur + a.monthly.toolsEur),
    previewsNeeded: a.previewConversion > 0 ? Math.ceil(n / a.previewConversion) : 0,
  };
}

/** Prix de vente minimum pour atteindre une marge cible (taux sur le HT). */
export function breakEvenPrice(generationEur: number, a: FinanceAssumptions, targetMarginRate = 0): number {
  // margin = priceHt*(1 - refund - target) - stripe% * priceHt*(1+vat) - fixed - gen - hosting = 0
  const hosting = a.monthly.ordersPerMonth > 0 ? (a.monthly.hostingEur + a.monthly.toolsEur) / a.monthly.ordersPerMonth : 0;
  const k = 1 - a.refundRate - targetMarginRate - a.stripe.percent * (1 + a.vatRate);
  if (k <= 0) return Infinity;
  const priceHt = (a.stripe.fixedEur + generationEur + hosting) / k;
  return priceHt * (1 + a.vatRate);
}

import "server-only";
import { existsSync } from "node:fs";
import sharp, { type OverlayOptions } from "sharp";
import { db, newId } from "../db";
import { env } from "../env";
import { getMockSettings, setMockSettings } from "../settings";
import { storage } from "../storage";
import { Magi2Provider } from "./fal";
import type { JobKind, JobStatus, Species } from "@/lib/types";

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  INTERFACE DE GÉNÉRATION — indépendante de tout fournisseur
 * ─────────────────────────────────────────────────────────────────────────────
 * Le reste du site ne connaît QUE cette interface. Pour brancher un vrai modèle
 * (Seedance, Kling, ...), il suffit d'écrire une classe qui l'implémente et de
 * l'enregistrer dans `REGISTRY` plus bas. Rien d'autre ne change : ni les pages,
 * ni les commandes, ni l'administration.
 *
 * Le contrat est asynchrone, comme les vraies API vidéo :
 *   submit()  -> renvoie tout de suite un identifiant de job
 *   poll()    -> renvoie l'état courant (file d'attente, en cours, terminé, échec)
 */

export interface GenerationRequest {
  kind: JobKind;
  /** Référence interne (commande) ; null pour un test lancé depuis l'administration. */
  orderId: string | null;
  templateSlug: string;
  /** Mise en scène décrite dans la configuration de production de l'aventure. */
  scenePrompt: string;
  /** Texte libre du client pour l'aventure « sur mesure ». */
  customPrompt: string | null;
  animals: { name: string; species: Species; referenceFiles: string[] }[];
  output: { aspectRatio: string; durationSeconds: number; resolution: "1080p" | "4k" };
  /**
   * Vidéo de référence (clé de stockage), facultative :
   * - « template » : mise en scène d'une aventure-vidéo à reproduire avec l'animal du client ;
   * - « edit » : vraie vidéo de l'animal à garder telle quelle, seule l'action change.
   */
  referenceVideo?: string | null;
  referenceVideoMode?: "template" | "edit";
}

export interface ProviderJobSnapshot {
  status: JobStatus;
  /** Avancement de 0 à 1. */
  progress: number;
  /** Clé de stockage du résultat, quand status === "completed". */
  resultFile?: string;
  errorCode?: string;
  errorMessage?: string;
  /** Coût réel facturé par le fournisseur, en centimes, une fois connu. */
  actualCostCents?: number;
}

export interface GenerationProvider {
  readonly id: string;
  /** Vrai si le fournisseur ne produit que des résultats simulés (aucune vraie génération). */
  readonly simulated: boolean;
  /** Vrai si un appel à ce fournisseur coûte de l'argent. */
  readonly paid: boolean;
  estimateCostCents(req: GenerationRequest): number;
  submit(req: GenerationRequest): Promise<{ providerJobId: string; estimatedCostCents: number }>;
  poll(providerJobId: string): Promise<ProviderJobSnapshot>;
}

// ─────────────────────────────────────────────────────────────────────────────
//  FOURNISSEUR DE SIMULATION
// ─────────────────────────────────────────────────────────────────────────────
// Se comporte comme un service distant : il garde son propre état (table
// mock_provider_jobs) et calcule l'avancement à partir de l'heure de création.
// Aucun minuteur en mémoire : un job survit donc au redémarrage du serveur, et le
// client peut fermer le site puis revenir plus tard.
// Les coûts indiqués sont FICTIFS (ordre de grandeur pour tester les tableaux de bord).

interface MockRow {
  id: string;
  kind: JobKind;
  request: string;
  created_at_ms: number;
  duration_ms: number;
  will_fail: number;
  cost_cents: number;
  result_file: string | null;
}

const QUEUE_SHARE = 0.12; // part du temps passée « en file d'attente »
const FAIL_AT = 0.55; // un job voué à l'échec échoue à ce stade de l'avancement

function escapeXml(s: string) {
  return s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);
}

export class MockGenerationProvider implements GenerationProvider {
  readonly id = "mock";
  readonly simulated = true;
  readonly paid = false;

  estimateCostCents(req: GenerationRequest): number {
    if (req.kind === "preview_image") return 4;
    return req.output.resolution === "4k" ? 260 : 180;
  }

  async submit(req: GenerationRequest) {
    const settings = getMockSettings();
    const forced = settings.forceNextFailure[req.kind];
    const willFail = forced || Math.random() < settings.failureRate;
    if (forced) {
      setMockSettings({ forceNextFailure: { ...settings.forceNextFailure, [req.kind]: false } });
    }
    const base = req.kind === "preview_image" ? settings.imageLatencyMs : settings.videoLatencyMs;
    const duration = Math.max(0, Math.round(base * (0.85 + Math.random() * 0.3)));
    const estimate = this.estimateCostCents(req);
    const id = `mock_${newId()}`;
    db()
      .prepare(
        "INSERT INTO mock_provider_jobs (id, kind, request, created_at_ms, duration_ms, will_fail, cost_cents) VALUES (?, ?, ?, ?, ?, ?, ?)"
      )
      .run(id, req.kind, JSON.stringify(req), Date.now(), duration, willFail ? 1 : 0, Math.round(estimate * (0.9 + Math.random() * 0.25)));
    return { providerJobId: id, estimatedCostCents: estimate };
  }

  async poll(providerJobId: string): Promise<ProviderJobSnapshot> {
    const row = db().prepare("SELECT * FROM mock_provider_jobs WHERE id = ?").get(providerJobId) as MockRow | undefined;
    if (!row) return { status: "failed", progress: 0, errorCode: "job_not_found", errorMessage: "Job inconnu du fournisseur" };

    const elapsed = Date.now() - row.created_at_ms;
    const ratio = row.duration_ms === 0 ? 1 : Math.min(1, elapsed / row.duration_ms);

    if (row.will_fail && ratio >= FAIL_AT) {
      return {
        status: "failed",
        progress: FAIL_AT,
        errorCode: "simulated_failure",
        errorMessage: "Échec simulé par le fournisseur de test",
        actualCostCents: 0,
      };
    }
    if (ratio < QUEUE_SHARE) return { status: "queued", progress: 0 };
    if (ratio < 1) {
      // Courbe douce : démarre vite, ralentit vers la fin, comme une vraie génération.
      const p = (ratio - QUEUE_SHARE) / (1 - QUEUE_SHARE);
      return { status: "processing", progress: Math.min(0.99, 1 - Math.pow(1 - p, 1.6)) };
    }

    let resultFile = row.result_file;
    if (!resultFile) {
      const req = JSON.parse(row.request) as GenerationRequest;
      resultFile = row.kind === "preview_image" ? await this.composePreview(row.id, req) : this.pickVideo(req);
      db().prepare("UPDATE mock_provider_jobs SET result_file = ? WHERE id = ?").run(resultFile, row.id);
    }
    return { status: "completed", progress: 1, resultFile, actualCostCents: row.cost_cents };
  }

  /** Le « film » simulé est simplement le clip provisoire de l'aventure (ou un clip générique). */
  private pickVideo(req: GenerationRequest): string {
    const own = `public/media/templates/${req.templateSlug}/film.mp4`;
    return /^[a-z0-9-]+$/.test(req.templateSlug) && storage.exists(own) ? own : "public/media/templates/sur-mesure/film.mp4";
  }

  /**
   * Aperçu simulé : un montage LOCAL (sharp) qui pose les vraies photos envoyées par le client
   * sur l'affiche de l'aventure, barré d'un bandeau « SIMULATION ». Ce n'est volontairement PAS
   * présenté comme une génération : l'objectif est de tester le parcours de bout en bout.
   */
  private async composePreview(jobId: string, req: GenerationRequest): Promise<string> {
    const W = 720;
    const H = 1280;
    const posterKey = `public/media/templates/${req.templateSlug}/poster.webp`;
    const posterPath =
      /^[a-z0-9-]+$/.test(req.templateSlug) && storage.exists(posterKey)
        ? storage.path(posterKey)
        : storage.path("public/media/templates/sur-mesure/poster.webp");

    const base = existsSync(posterPath)
      ? sharp(posterPath).resize(W, H, { fit: "cover" })
      : sharp({ create: { width: W, height: H, channels: 3, background: "#CDBDF2" } });

    const layers: OverlayOptions[] = [];
    const shots = req.animals.filter((a) => a.referenceFiles.length > 0).slice(0, 3);
    const size = shots.length === 1 ? 300 : shots.length === 2 ? 250 : 200;
    const gap = 22;
    const total = shots.length * size + (shots.length - 1) * gap;
    for (let i = 0; i < shots.length; i++) {
      const file = storage.path(shots[i].referenceFiles[0]);
      if (!existsSync(file)) continue;
      const mask = Buffer.from(`<svg width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${size * 0.22}" fill="#fff"/></svg>`);
      const photo = await sharp(file)
        .resize(size, size, { fit: "cover", position: "attention" })
        .composite([{ input: mask, blend: "dest-in" }])
        .png()
        .toBuffer();
      const left = Math.round((W - total) / 2 + i * (size + gap));
      const top = 150;
      const frame = Buffer.from(
        `<svg width="${size + 20}" height="${size + 20}"><rect x="2" y="2" width="${size + 16}" height="${size + 16}" rx="${size * 0.22 + 8}" fill="#FFF8EC"/></svg>`
      );
      layers.push({ input: frame, left: left - 10, top: top - 10 }, { input: photo, left, top });
    }

    const names = req.animals.map((a) => a.name.trim()).filter(Boolean).join(" · ").slice(0, 48);
    const overlay = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <g transform="rotate(-8 360 640)">
          <rect x="-60" y="566" width="840" height="110" fill="#2A1B33" opacity="0.88"/>
          <text x="360" y="622" font-family="Arial, Helvetica, sans-serif" font-size="44" font-weight="700" letter-spacing="10" text-anchor="middle" fill="#FFF8EC">SIMULATION</text>
          <text x="360" y="656" font-family="Arial, Helvetica, sans-serif" font-size="20" letter-spacing="2" text-anchor="middle" fill="#F4C95D">MONTAGE DE TEST — PAS UNE VRAIE GÉNÉRATION</text>
        </g>
        ${names ? `<rect x="${W / 2 - 220}" y="${150 + size + 26}" width="440" height="52" rx="26" fill="#FFF8EC"/><text x="${W / 2}" y="${150 + size + 61}" font-family="Arial, Helvetica, sans-serif" font-size="26" font-weight="700" text-anchor="middle" fill="#2A1B33">${escapeXml(names)}</text>` : ""}
      </svg>`
    );
    layers.push({ input: overlay, left: 0, top: 0 });

    const out = await base.composite(layers).webp({ quality: 84 }).toBuffer();
    const key = `private/generated/${req.orderId ?? "tests"}/${jobId}.webp`;
    storage.write(key, out);
    return key;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  REGISTRE + GARDE-FOU ANTI-DÉPENSE
// ─────────────────────────────────────────────────────────────────────────────

const REGISTRY: Record<string, () => GenerationProvider> = {
  mock: () => new MockGenerationProvider(),
  // Magi-2 (fal.ai) : film uniquement. Choisi par le propriétaire le 2026-12-12.
  magi2: () => new Magi2Provider(),
};

/** Fournisseur configuré pour un type de job : l'aperçu et le film peuvent venir de services différents. */
export const configuredProviderId = (kind: JobKind) =>
  kind === "video" ? env.videoGenerationProvider : env.generationProvider;

export function resolveGenerationProvider(
  id: string = env.generationProvider,
  allowPaid: boolean = env.allowPaidGeneration
): GenerationProvider {
  const factory = REGISTRY[id];
  if (!factory) {
    throw new Error(
      `Fournisseur de génération inconnu : "${id}". Disponibles : ${Object.keys(REGISTRY).join(", ")}.`
    );
  }
  const provider = factory();
  // Double verrou : même si quelqu'un configure un fournisseur payant, rien ne part sans accord explicite.
  if (provider.paid && !allowPaid) {
    throw new Error(
      `Le fournisseur "${id}" est payant. Refus de l'utiliser tant que ALLOW_PAID_GENERATION n'est pas "true".`
    );
  }
  return provider;
}

/** Fournisseur ayant créé un job donné (utile si la configuration a changé entre-temps). */
export function providerForJob(providerId: string): GenerationProvider {
  // Ne sert qu'à interroger un job déjà lancé (aucune dépense) : on le suit même si le verrou a été refermé depuis.
  return resolveGenerationProvider(providerId, true);
}

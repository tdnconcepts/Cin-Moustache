import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { db, newId, tx } from "../db";
import { env } from "../env";
import { AppError } from "../errors";
import { storage } from "../storage";
import type { GenerationProvider, GenerationRequest, ProviderJobSnapshot } from "./generation";

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  MAGI-2 via fal.ai — vrai fournisseur vidéo (payant)
 * ─────────────────────────────────────────────────────────────────────────────
 * Choisi par le propriétaire après le banc d'essai (docs/RD-VIDEO-BENCHMARK.md, docs/DECISIONS.md).
 * - Film uniquement : Magi-2 ne fait pas d'image fixe ; l'aperçu reste géré par un autre fournisseur.
 * - Prix : 0,10 $ par seconde produite (1080p). Les photos et vidéos de référence ne sont pas facturées.
 * - Garde-fous : double verrou (generation.ts) + plafond GENERATION_BUDGET_USD vérifié AVANT chaque envoi,
 *   le coût étant réservé dans fal_jobs avant l'appel (comme le registre du laboratoire).
 * - Confidentialité : en-tête « X-Fal-Store-IO: 0 » (pas de conservation des entrées/sorties chez fal),
 *   vidéo de référence déposée avec une expiration de 24 h, images ré-encodées sans métadonnées.
 */

export const MAGI2_ENDPOINT = "sand-ai/magi-2/reference-to-video";
const QUEUE = "https://queue.fal.run";
const STORAGE_INIT = "https://rest.alpha.fal.ai/storage/upload/initiate?storage_type=fal-cdn-v3";
export const MAGI2_USD_PER_SECOND = 0.1;
export const MAGI2_MIN_SECONDS = 4;
export const MAGI2_MAX_SECONDS = 30;
const MAX_REFERENCE_IMAGES = 10;
/** Intervalle minimal entre deux interrogations de fal (la page client interroge le site toutes les 1,5 s). */
const POLL_EVERY_MS = 10_000;

interface FalJobRow {
  id: string;
  endpoint: string;
  order_id: string | null;
  request_id: string | null;
  status_url: string | null;
  response_url: string | null;
  duration_s: number;
  cost_usd_cents: number;
  state: string; // submitting | queued | processing | completed | failed
  created_at_ms: number;
  last_poll_ms: number;
  error_code: string | null;
  error_message: string | null;
  result_file: string | null;
}

const falKey = () => process.env.FAL_KEY ?? "";
const budgetUsd = () => {
  const n = Number(process.env.GENERATION_BUDGET_USD ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const eurPerUsd = () => {
  try {
    const raw = JSON.parse(readFileSync(path.join(/*turbopackIgnore: true*/ process.cwd(), "content", "finance.defaults.json"), "utf8"));
    return Number(raw.eurPerUsd) || 0.926;
  } catch {
    return 0.926;
  }
};
const toEurCents = (usdCents: number) => Math.round(usdCents * eurPerUsd());

/** Somme réservée (en cents de dollar) par toutes les générations fal du site. Les envois refusés par fal comptent 0. */
export function falSpentUsdCents(): number {
  return (db().prepare("SELECT COALESCE(SUM(cost_usd_cents), 0) AS n FROM fal_jobs").get() as { n: number }).n;
}
export function falBudget() {
  return { budgetUsd: budgetUsd(), spentUsd: falSpentUsdCents() / 100, keyPresent: falKey().length > 0 };
}

export const clampSeconds = (s: number) =>
  Math.min(MAGI2_MAX_SECONDS, Math.max(MAGI2_MIN_SECONDS, Math.round(Number.isFinite(s) ? s : 20)));

const SPECIES_EN: Record<string, string> = { cat: "cat", dog: "dog", rabbit: "rabbit", other: "pet" };

/**
 * Texte de la scène : mise en scène de l'aventure + idée du client. L'aventure « sur mesure » a pour mise en scène
 * le gabarit « {customer_prompt} », remplacé par le texte du client (sans le répéter).
 */
export function sceneText(req: GenerationRequest): string {
  const custom = (req.customPrompt ?? "").trim();
  const base = (req.scenePrompt ?? "").trim();
  if (base.includes("{customer_prompt}")) return base.replaceAll("{customer_prompt}", custom).trim();
  return [base, custom].filter(Boolean).join(" ");
}

/** Délai au-delà duquel un film jamais terminé est déclaré en échec (le banc d'essai : 7 à 17 min). */
const DEADLINE_MS = 60 * 60 * 1000;

/**
 * Prompt envoyé à Magi-2. Générique (aucune description propre à un animal) : l'identité vient des photos.
 * Exporté pour les tests unitaires.
 */
export function buildMagiPrompt(req: GenerationRequest): string {
  const animals = req.animals.length ? req.animals : [{ name: "", species: "cat" as const, referenceFiles: [] }];
  const who = animals.length === 1
    ? `the ${SPECIES_EN[animals[0].species] ?? "pet"}`
    : `the ${animals.length} animals (${animals.map((a) => SPECIES_EN[a.species] ?? "pet").join(", ")})`;
  const parts: string[] = [];
  if (req.referenceVideo) {
    parts.push(
      req.referenceVideoMode === "edit"
        ? `The reference video is a real smartphone clip of ${who}. Reproduce the reference video exactly (same animal, same place, same lighting, same framing, same handheld camera movement), except for the action described below. It must look like real, unedited smartphone footage.`
        : `The reference video shows the staging to follow: keep its setting, action, timing and camera movement, but the animal in it must be replaced by ${who} from the reference images.`
    );
  }
  const scene = sceneText(req);
  if (scene) parts.push(req.referenceVideo ? `Action: ${scene}` : scene);
  parts.push(
    `${who[0].toUpperCase()}${who.slice(1)} must be exactly the animal${animals.length > 1 ? "s" : ""} shown in the reference images: same face, fur, colours, markings and proportions. Real animal${animals.length > 1 ? "s" : ""} with natural anatomy. Photorealistic, natural motion, no text, no watermark.`
  );
  return parts.join(" ").slice(0, 2500);
}

async function falFetch(url: string, init: RequestInit = {}) {
  const key = falKey();
  if (!key) throw new AppError("generation_not_configured", 503);
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Key ${key}`, "X-Fal-Store-IO": "0", ...(init.body && typeof init.body === "string" ? { "Content-Type": "application/json" } : {}), ...init.headers },
    signal: AbortSignal.timeout(60_000),
  });
  return res;
}

/** Image de référence ré-encodée (JPEG, 1536 px max, sans métadonnées) en data URI. */
async function imageDataUri(key: string): Promise<string> {
  // Lecture en mémoire : sharp ne garde ainsi aucun fichier ouvert (sous Windows, cela bloquerait sa suppression).
  const buf = await sharp(readFileSync(storage.path(key))).rotate().resize(1536, 1536, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 86 }).toBuffer();
  return `data:image/jpeg;base64,${buf.toString("base64")}`;
}

/** Dépose une vidéo dans le stockage fal (expiration 24 h) et renvoie son adresse. */
async function uploadVideo(key: string): Promise<string> {
  const init = await falFetch(STORAGE_INIT, {
    method: "POST",
    headers: { "X-Fal-Object-Lifecycle-Preference": JSON.stringify({ expiration_duration_seconds: 86400 }) },
    body: JSON.stringify({ content_type: "video/mp4", file_name: "reference.mp4" }),
  });
  if (!init.ok) throw new Error(`fal storage initiate HTTP ${init.status}`);
  const { upload_url, file_url } = (await init.json()) as { upload_url: string; file_url: string };
  const put = await fetch(upload_url, { method: "PUT", headers: { "Content-Type": "video/mp4" }, body: readFileSync(storage.path(key)), signal: AbortSignal.timeout(120_000) });
  if (!put.ok) throw new Error(`fal storage upload HTTP ${put.status}`);
  return file_url;
}

/** Répartit au plus 10 photos entre les animaux (chacun au moins une). */
export function pickReferenceImages(req: GenerationRequest): string[] {
  const lists = req.animals.map((a) => [...a.referenceFiles]);
  const picked: string[] = [];
  for (let round = 0; picked.length < MAX_REFERENCE_IMAGES && lists.some((l) => l.length); round++) {
    for (const l of lists) {
      const next = l.shift();
      if (next && picked.length < MAX_REFERENCE_IMAGES) picked.push(next);
    }
  }
  return picked;
}

function classify(status: number, text: string): { code: string; message: string } {
  const lower = text.toLowerCase();
  if (lower.includes("content_policy") || lower.includes("content policy")) return { code: "content_refused", message: "Refusé par le filtre de contenu de fal" };
  if (status === 504 || status === 503 || status === 502) return { code: "provider_unavailable", message: `Service fal indisponible (HTTP ${status})` };
  return { code: "provider_error", message: `Erreur fal HTTP ${status} : ${text.slice(0, 300)}` };
}

const row = (id: string) => db().prepare("SELECT * FROM fal_jobs WHERE id = ?").get(id) as FalJobRow | undefined;
const update = (id: string, fields: Partial<FalJobRow>) => {
  const keys = Object.keys(fields) as (keyof FalJobRow)[];
  db().prepare(`UPDATE fal_jobs SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`).run(...keys.map((k) => fields[k] as never), id);
};

/** Téléchargements en cours, pour ne jamais rapatrier deux fois le même résultat. */
const downloads = new Map<string, Promise<void>>();

export class Magi2Provider implements GenerationProvider {
  readonly id = "magi2";
  readonly simulated = false;
  readonly paid = true;

  estimateCostCents(req: GenerationRequest): number {
    return toEurCents(Math.round(clampSeconds(req.output.durationSeconds) * MAGI2_USD_PER_SECOND * 100));
  }

  async submit(req: GenerationRequest) {
    if (req.kind !== "video") throw new Error("Magi-2 ne produit que le film (pas d'aperçu image).");
    const seconds = clampSeconds(req.output.durationSeconds);
    const costUsdCents = Math.round(seconds * MAGI2_USD_PER_SECOND * 100);
    const images = pickReferenceImages(req);
    if (!images.length) throw new AppError("photos_required");
    // Sans mise en scène, Magi-2 produirait un film sans histoire : on refuse avant toute dépense.
    if (sceneText(req).length < 10) throw new AppError("custom_prompt_required");

    // Plafond : réservation du coût AVANT l'appel, dans une seule transaction SQLite.
    const id = `magi2_${newId()}`;
    const budgetCents = Math.round(budgetUsd() * 100);
    tx(() => {
      if (falSpentUsdCents() + costUsdCents > budgetCents) throw new AppError("generation_budget_reached", 402);
      db()
        .prepare(`INSERT INTO fal_jobs (id, endpoint, order_id, duration_s, cost_usd_cents, state, created_at_ms, last_poll_ms) VALUES (?, ?, ?, ?, ?, 'submitting', ?, 0)`)
        .run(id, MAGI2_ENDPOINT, req.orderId, seconds, costUsdCents, Date.now());
    });

    let posted = false;
    try {
      const input: Record<string, unknown> = {
        prompt: buildMagiPrompt(req),
        reference_image_urls: await Promise.all(images.map(imageDataUri)),
        duration: seconds,
        aspect_ratio: req.output.aspectRatio || "9:16",
        generate_audio: false,
      };
      if (req.referenceVideo) input.reference_video_urls = [await uploadVideo(req.referenceVideo)];
      posted = true;
      const res = await falFetch(`${QUEUE}/${MAGI2_ENDPOINT}`, { method: "POST", body: JSON.stringify(input) });
      const text = await res.text();
      if (!res.ok) {
        const err = classify(res.status, text);
        // Refus à l'entrée (4xx) : fal ne facture rien, la réservation est libérée.
        update(id, { state: "failed", error_code: err.code, error_message: err.message, ...(res.status < 500 ? { cost_usd_cents: 0 } : {}) });
        throw new Error(err.message);
      }
      const q = JSON.parse(text) as { request_id: string; status_url: string; response_url: string };
      update(id, { request_id: q.request_id, status_url: q.status_url, response_url: q.response_url, state: "queued" });
    } catch (e) {
      const r = row(id);
      // Échec AVANT l'envoi de la demande (lecture d'une photo, dépôt de la vidéo) : rien n'a pu être facturé.
      if (r?.state === "submitting") update(id, { state: "failed", error_code: "submit_error", error_message: String((e as Error).message).slice(0, 300), ...(posted ? {} : { cost_usd_cents: 0 }) });
      throw e;
    }
    return { providerJobId: id, estimatedCostCents: toEurCents(costUsdCents) };
  }

  async poll(providerJobId: string): Promise<ProviderJobSnapshot> {
    const r = row(providerJobId);
    if (!r) return { status: "failed", progress: 0, errorCode: "job_not_found", errorMessage: "Job inconnu" };
    const cost = toEurCents(r.cost_usd_cents);
    if (r.state === "completed" && r.result_file) return { status: "completed", progress: 1, resultFile: r.result_file, actualCostCents: cost };
    if (r.state === "failed") return { status: "failed", progress: 0, errorCode: r.error_code ?? "provider_error", errorMessage: r.error_message ?? undefined, actualCostCents: cost };

    const now = Date.now();
    // Avancement estimé d'après le temps observé au banc d'essai (≈ 7 à 13 min pour 5 à 10 s).
    const expectedMs = (120 + 60 * r.duration_s) * 1000;
    const progress = Math.min(0.95, (now - r.created_at_ms) / expectedMs);

    if (now - r.last_poll_ms >= POLL_EVERY_MS && r.status_url) {
      update(r.id, { last_poll_ms: now });
      try {
        const res = await falFetch(r.status_url);
        if (!res.ok) {
          // 404/410 : fal ne connaît plus la demande. Autres erreurs : on réessaiera au prochain passage.
          if (res.status === 404 || res.status === 410) update(r.id, { state: "failed", error_code: "provider_lost", error_message: `Demande inconnue de fal (HTTP ${res.status})` });
          console.error(`[magi2] statut HTTP ${res.status}`);
        }
        const s = (res.ok ? await res.json().catch(() => ({})) : {}) as { status?: string };
        if (s.status === "IN_QUEUE") update(r.id, { state: "queued" });
        else if (s.status === "IN_PROGRESS") update(r.id, { state: "processing" });
        else if (s.status === "COMPLETED") await this.collect(r);
      } catch (e) {
        console.error("[magi2] interrogation de fal impossible", e);
      }
    }
    let fresh = row(r.id)!;
    if (fresh.state !== "completed" && fresh.state !== "failed" && now - fresh.created_at_ms > DEADLINE_MS) {
      update(r.id, { state: "failed", error_code: "provider_timeout", error_message: "Aucun résultat après 60 minutes" });
      fresh = row(r.id)!;
    }
    if (fresh.state === "completed" && fresh.result_file) return { status: "completed", progress: 1, resultFile: fresh.result_file, actualCostCents: cost };
    if (fresh.state === "failed") return { status: "failed", progress: 0, errorCode: fresh.error_code ?? "provider_error", errorMessage: fresh.error_message ?? undefined, actualCostCents: toEurCents(fresh.cost_usd_cents) };
    return fresh.state === "queued" ? { status: "queued", progress: 0 } : { status: "processing", progress: Math.max(0.02, progress) };
  }

  /** Récupère le résultat terminé et le copie dans le stockage privé (une seule fois). */
  private collect(r: FalJobRow): Promise<void> {
    const running = downloads.get(r.id);
    if (running) return running;
    const p = (async () => {
      const res = await falFetch(r.response_url!);
      const text = await res.text();
      if (!res.ok) {
        const err = classify(res.status, text);
        update(r.id, { state: "failed", error_code: err.code, error_message: err.message });
        return;
      }
      const out = JSON.parse(text) as { video?: { url?: string } };
      if (!out.video?.url) {
        update(r.id, { state: "failed", error_code: "no_output", error_message: "Réponse fal sans vidéo" });
        return;
      }
      const file = await fetch(out.video.url, { signal: AbortSignal.timeout(180_000) });
      if (!file.ok) throw new Error(`téléchargement HTTP ${file.status}`);
      const key = `private/generated/${r.order_id ?? "tests"}/${r.id}.mp4`;
      storage.write(key, Buffer.from(await file.arrayBuffer()));
      update(r.id, { state: "completed", result_file: key });
    })().finally(() => downloads.delete(r.id));
    downloads.set(r.id, p);
    return p;
  }
}

/** Indique, pour l'administration, si Magi-2 est réellement actif pour les films. */
export const magi2Active = () => env.videoGenerationProvider === "magi2" && env.allowPaidGeneration;

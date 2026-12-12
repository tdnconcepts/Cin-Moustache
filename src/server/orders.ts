import "server-only";
import { randomBytes } from "node:crypto";
import sharp, { type OutputInfo } from "sharp";
import { db, newId, nowIso, tx } from "./db";
import { env } from "./env";
import { AppError } from "./errors";
import { decrypt, encrypt, newAccessToken, sha256 } from "./secrets";
import { addToAnimalCount, getLimits, getPricing } from "./settings";
import { storage } from "./storage";
import { getTemplateRow, isCompatible, toTemplateView, type TemplateRow } from "./templates";
import { configuredProviderId, providerForJob, resolveGenerationProvider, type GenerationProvider, type GenerationRequest } from "./providers/generation";
import { resolvePaymentProvider } from "./providers/payment";
import { resolveEmailProvider } from "./providers/email";
import { createT, getMessages, resolveLocale } from "@/i18n";
import {
  LIMITS,
  SPECIES,
  type AnimalView,
  type JobKind,
  type JobStatus,
  type JobView,
  type OrderStatus,
  type OrderView,
  type PaymentMethod,
  type Species,
} from "@/lib/types";

/**
 * Cycle de vie d'une commande :
 *
 *   draft ──(aperçu gratuit)──▶ preview_pending ──▶ preview_ready ──(paiement)──▶ video_pending ──▶ video_ready
 *                                     │                                               │
 *                                     ▼                                               ▼
 *                               preview_failed ──(réessayer)                    video_failed ──(réessayer, sans repayer)
 *
 * Les commandes sont « invitées » : pas de compte. L'accès se fait par un jeton aléatoire de 256 bits
 * présent dans le lien ; seule son empreinte SHA-256 est stockée.
 */

export interface OrderRow {
  id: string;
  ref: string;
  token_hash: string;
  status: OrderStatus;
  locale: string;
  template_id: string | null;
  custom_prompt: string | null;
  email: string | null;
  watermark: number;
  upgrade_4k: number;
  paid_at: string | null;
  ready_email_sent: number;
  link_token_enc: string | null;
  share_id: string | null;
  photos_deleted_at: string | null;
  failure_email_attempt: number;
  /** 1 : le film peut partir chez le vrai fournisseur payant (voir providerForOrder). */
  real_generation: number;
  created_at: string;
  updated_at: string;
}

export interface JobRow {
  id: string;
  order_id: string | null;
  kind: JobKind;
  provider: string;
  provider_job_id: string;
  status: JobStatus;
  progress: number;
  attempt: number;
  simulated: number;
  estimated_cost_cents: number;
  actual_cost_cents: number | null;
  error_code: string | null;
  error_message: string | null;
  result_file: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

interface AnimalRow {
  id: string;
  order_id: string;
  position: number;
  name: string;
  species: Species;
}

interface PhotoRow {
  id: string;
  order_id: string;
  animal_id: string;
  file: string;
}

// ───────────────────────── lecture ─────────────────────────

export function getOrderByToken(token: string): OrderRow | undefined {
  if (!/^[\w-]{20,100}$/.test(token)) return undefined;
  return db().prepare("SELECT * FROM orders WHERE token_hash = ?").get(sha256(token)) as OrderRow | undefined;
}

export function getOrderByShareId(shareId: string): OrderRow | undefined {
  if (!/^[\w-]{10,40}$/.test(shareId)) return undefined;
  return db().prepare("SELECT * FROM orders WHERE share_id = ? AND status = 'video_ready'").get(shareId) as OrderRow | undefined;
}

export function getOrderById(id: string): OrderRow | undefined {
  return db().prepare("SELECT * FROM orders WHERE id = ?").get(id) as OrderRow | undefined;
}

export function requireOrder(token: string): OrderRow {
  const order = getOrderByToken(token);
  if (!order) throw new AppError("order_not_found", 404);
  return order;
}

export function animalsOf(orderId: string): AnimalRow[] {
  return db().prepare("SELECT * FROM animals WHERE order_id = ? ORDER BY position").all(orderId) as unknown as AnimalRow[];
}

function photosOf(orderId: string): PhotoRow[] {
  return db().prepare("SELECT * FROM photos WHERE order_id = ? ORDER BY created_at").all(orderId) as unknown as PhotoRow[];
}

export function latestJob(orderId: string, kind: JobKind): JobRow | undefined {
  return db()
    .prepare("SELECT * FROM generation_jobs WHERE order_id = ? AND kind = ? ORDER BY attempt DESC LIMIT 1")
    .get(orderId, kind) as JobRow | undefined;
}

export function getPhoto(order: OrderRow, photoId: string): PhotoRow | undefined {
  return db().prepare("SELECT * FROM photos WHERE id = ? AND order_id = ?").get(photoId, order.id) as PhotoRow | undefined;
}

function jobView(job: JobRow | undefined, url: string): JobView | null {
  if (!job) return null;
  return {
    status: job.status,
    progress: job.progress,
    attempt: job.attempt,
    simulated: job.simulated === 1,
    // Plus d'adresse si le fichier a été supprimé à la demande du client.
    url: job.status === "completed" && job.result_file ? url : null,
    errorCode: job.error_code,
  };
}

/** Vue publique d'une commande (ce que reçoit le navigateur). Ne contient aucun identifiant interne sensible. */
export function toOrderView(order: OrderRow, token: string): OrderView {
  const base = `/api/orders/${token}`;
  const photos = photosOf(order.id);
  const animals: AnimalView[] = animalsOf(order.id).map((a) => ({
    id: a.id,
    name: a.name,
    species: a.species,
    photos: photos.filter((p) => p.animal_id === a.id).map((p) => ({ id: p.id, url: `${base}/photos/${p.id}` })),
  }));
  const template = order.template_id ? getTemplateRow(order.template_id) : undefined;
  const generation = resolveGenerationProvider();
  const payment = resolvePaymentProvider();
  const email = resolveEmailProvider();
  const preview = latestJob(order.id, "preview_image");
  const video = latestJob(order.id, "video");
  return {
    ref: order.ref,
    status: order.status,
    createdAt: order.created_at,
    email: order.email,
    animals,
    template: template ? toTemplateView(template, order.locale) : null,
    customPrompt: order.custom_prompt,
    preview: jobView(preview, `${base}/preview?v=${preview?.attempt ?? 1}`),
    video: jobView(video, `${base}/video?v=${video?.attempt ?? 1}`),
    pricing: getPricing(),
    options: { watermark: order.watermark === 1, upgrade4k: order.upgrade_4k === 1 },
    paid: Boolean(order.paid_at),
    canRetry: canRetry(order),
    erasable: erasePolicy(order),
    photosDeleted: Boolean(order.photos_deleted_at),
    retentionDays: getLimits().unpaidRetentionDays,
    shareUrl: order.share_id && order.status === "video_ready" ? `${env.appUrl}/film/${order.share_id}` : null,
    modes: {
      generation: generation.id,
      payment: payment.id,
      email: email.id,
      simulated: generation.simulated || payment.test || email.simulated,
    },
  };
}

// ───────────────────────── brouillon : animaux, photos, aventure ─────────────────────────

function touch(orderId: string, fields: Record<string, string | number | null> = {}) {
  const keys = Object.keys(fields);
  const set = [...keys.map((k) => `${k} = ?`), "updated_at = ?"].join(", ");
  db().prepare(`UPDATE orders SET ${set} WHERE id = ?`).run(...keys.map((k) => fields[k]), nowIso(), orderId);
}

function requireDraft(order: OrderRow) {
  if (order.status !== "draft") throw new AppError("order_locked", 409);
}

const cleanName = (v: unknown) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 30);
const cleanSpecies = (v: unknown): Species => ((SPECIES as readonly string[]).includes(String(v)) ? (v as Species) : "cat");

export function createOrder(locale?: string): { order: OrderRow; token: string } {
  const token = newAccessToken();
  const id = newId();
  const now = nowIso();
  // Référence lisible pour le client et le support (sans caractères ambigus).
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const ref = "MPM-" + Array.from(randomBytes(6), (b) => alphabet[b % alphabet.length]).join("");
  tx(() => {
    db()
      .prepare("INSERT INTO orders (id, ref, token_hash, status, locale, created_at, updated_at) VALUES (?, ?, ?, 'draft', ?, ?, ?)")
      .run(id, ref, sha256(token), resolveLocale(locale), now, now);
    db().prepare("INSERT INTO animals (id, order_id, position, name, species) VALUES (?, ?, 0, '', 'cat')").run(newId(), id);
  });
  return { order: getOrderById(id)!, token };
}

export function addAnimal(order: OrderRow, input: { name?: unknown; species?: unknown }) {
  requireDraft(order);
  const animals = animalsOf(order.id);
  if (animals.length >= LIMITS.maxAnimals) throw new AppError("too_many_animals");
  const position = animals.length ? Math.max(...animals.map((a) => a.position)) + 1 : 0;
  db()
    .prepare("INSERT INTO animals (id, order_id, position, name, species) VALUES (?, ?, ?, ?, ?)")
    .run(newId(), order.id, position, cleanName(input.name), cleanSpecies(input.species));
  // Changer la composition du groupe peut rendre l'aventure choisie incompatible : on la vérifie à l'étape suivante.
  touch(order.id);
}

export function updateAnimal(order: OrderRow, animalId: string, input: { name?: unknown; species?: unknown }) {
  requireDraft(order);
  const animal = animalsOf(order.id).find((a) => a.id === animalId);
  if (!animal) throw new AppError("animal_not_found", 404);
  db()
    .prepare("UPDATE animals SET name = ?, species = ? WHERE id = ?")
    .run(input.name === undefined ? animal.name : cleanName(input.name), input.species === undefined ? animal.species : cleanSpecies(input.species), animalId);
  touch(order.id);
}

export function removeAnimal(order: OrderRow, animalId: string) {
  requireDraft(order);
  const animals = animalsOf(order.id);
  if (!animals.some((a) => a.id === animalId)) throw new AppError("animal_not_found", 404);
  if (animals.length <= 1) throw new AppError("last_animal");
  for (const p of photosOf(order.id).filter((p) => p.animal_id === animalId)) storage.remove(p.file);
  db().prepare("DELETE FROM animals WHERE id = ?").run(animalId);
  touch(order.id);
}

/**
 * Enregistre une photo de référence.
 * Sécurité : on ne garde jamais le fichier envoyé tel quel. L'image est décodée puis ré-encodée en JPEG
 * (ce qui élimine tout contenu non-image et les métadonnées, dont la position GPS), sous un nom aléatoire,
 * dans un dossier privé non servi par le site.
 */
export async function addPhoto(order: OrderRow, animalId: string, file: File) {
  requireDraft(order);
  if (!animalsOf(order.id).some((a) => a.id === animalId)) throw new AppError("animal_not_found", 404);
  const count = photosOf(order.id).filter((p) => p.animal_id === animalId).length;
  if (count >= LIMITS.maxPhotosPerAnimal) throw new AppError("too_many_photos");
  if (file.size === 0) throw new AppError("photo_invalid");
  if (file.size > LIMITS.maxPhotoBytes) throw new AppError("photo_too_large", 413);

  let out: { data: Buffer; info: OutputInfo };
  try {
    const input = Buffer.from(await file.arrayBuffer());
    const meta = await sharp(input).metadata();
    if (!meta.format || !["jpeg", "png", "webp", "heif"].includes(meta.format)) throw new Error("format");
    out = await sharp(input)
      .rotate() // applique l'orientation EXIF avant de retirer les métadonnées
      .resize(2048, 2048, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 88, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });
  } catch {
    throw new AppError("photo_invalid");
  }
  if (out.info.width < 200 || out.info.height < 200) throw new AppError("photo_too_small");

  const id = newId();
  const key = `private/uploads/${order.id}/${id}.jpg`;
  storage.write(key, out.data);
  db()
    .prepare("INSERT INTO photos (id, order_id, animal_id, file, width, height, bytes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run(id, order.id, animalId, key, out.info.width, out.info.height, out.data.length, nowIso());
  touch(order.id);
}

export function removePhoto(order: OrderRow, photoId: string) {
  requireDraft(order);
  const photo = getPhoto(order, photoId);
  if (!photo) throw new AppError("photo_not_found", 404);
  storage.remove(photo.file);
  db().prepare("DELETE FROM photos WHERE id = ?").run(photoId);
  touch(order.id);
}

export function setAdventure(order: OrderRow, input: { templateId?: unknown; customPrompt?: unknown }) {
  requireDraft(order);
  const template = getTemplateRow(String(input.templateId ?? ""));
  if (!template || template.status !== "published") throw new AppError("template_not_found", 404);
  const prompt = String(input.customPrompt ?? "").replace(/[\u0000-\u0008\u000b-\u001f]/g, "").trim().slice(0, LIMITS.maxCustomPromptLength);
  touch(order.id, { template_id: template.id, custom_prompt: template.is_custom ? prompt : null });
}

// ───────────────────────── génération ─────────────────────────

/**
 * Adresse d'un média du catalogue → clé de stockage (vidéo de référence d'une aventure-vidéo).
 * Seuls les médias envoyés depuis l'administration (/api/media/…) et ceux du dossier public sont acceptés.
 */
export function mediaUrlToKey(url: unknown): string | null {
  const u = String(url ?? "").trim();
  let m = /^\/api\/media\/([A-Za-z0-9_-]+\.mp4)$/.exec(u);
  if (m) return `private/media/${m[1]}`;
  m = /^\/media\/([A-Za-z0-9_\/-]+\.mp4)$/.exec(u);
  if (m && !m[1].includes("..")) return `public/media/${m[1]}`;
  return null;
}

/** Vidéo de référence d'une aventure-vidéo (production.referenceVideoUrl), si le fichier existe. */
export function templateReferenceVideo(production: Record<string, unknown>): string | null {
  const key = mediaUrlToKey(production.referenceVideoUrl);
  return key && storage.exists(key) ? key : null;
}

function buildRequest(order: OrderRow, template: TemplateRow, kind: JobKind): GenerationRequest {
  const photos = photosOf(order.id);
  const production = JSON.parse(template.production) as Record<string, unknown>;
  const referenceVideo = templateReferenceVideo(production);
  return {
    referenceVideo,
    referenceVideoMode: "template",
    kind,
    orderId: order.id,
    templateSlug: template.slug,
    scenePrompt: String(production.scenePrompt ?? ""),
    customPrompt: order.custom_prompt,
    animals: animalsOf(order.id).map((a) => ({
      name: a.name,
      species: a.species,
      referenceFiles: photos.filter((p) => p.animal_id === a.id).map((p) => p.file),
    })),
    output: {
      aspectRatio: String(production.aspectRatio ?? "9:16"),
      durationSeconds: Number(production.durationSeconds ?? 20),
      resolution: order.upgrade_4k === 1 ? "4k" : "1080p",
    },
  };
}

/**
 * Fournisseur d'un job de commande. Tant que le paiement est simulé, un fournisseur PAYANT n'est utilisé que pour
 * les commandes marquées real_generation (payées depuis ce PC, ou PAID_GENERATION_SCOPE=all) ; les autres restent
 * en simulation, pour qu'un visiteur du tunnel ne puisse pas déclencher de dépense.
 */
function providerForOrder(order: OrderRow, kind: JobKind): GenerationProvider {
  const provider = resolveGenerationProvider(configuredProviderId(kind));
  if (provider.paid && order.real_generation !== 1) return resolveGenerationProvider("mock");
  return provider;
}

async function submitJob(order: OrderRow, kind: JobKind): Promise<void> {
  const template = order.template_id ? getTemplateRow(order.template_id) : undefined;
  if (!template) throw new AppError("adventure_required");
  const provider = providerForOrder(order, kind);
  const previous = latestJob(order.id, kind);
  const { providerJobId, estimatedCostCents } = await provider.submit(buildRequest(order, template, kind));
  const now = nowIso();
  db()
    .prepare(
      `INSERT INTO generation_jobs (id, order_id, kind, provider, provider_job_id, status, progress, attempt, simulated,
        estimated_cost_cents, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'queued', 0, ?, ?, ?, ?, ?)`
    )
    .run(newId(), order.id, kind, provider.id, providerJobId, (previous?.attempt ?? 0) + 1, provider.simulated ? 1 : 0, estimatedCostCents, now, now);
}

/** Vérifie que la commande est complète avant de lancer l'aperçu gratuit. */
function assertReadyForPreview(order: OrderRow) {
  const animals = animalsOf(order.id);
  const photos = photosOf(order.id);
  if (animals.length === 0 || animals.some((a) => !photos.some((p) => p.animal_id === a.id))) throw new AppError("photos_required");
  const template = order.template_id ? getTemplateRow(order.template_id) : undefined;
  if (!template || template.status !== "published") throw new AppError("adventure_required");
  if (!isCompatible(toTemplateView(template, order.locale), animals)) throw new AppError("adventure_incompatible");
  if (template.is_custom && (order.custom_prompt ?? "").length < 10) throw new AppError("custom_prompt_required");
}

/** Lance l'aperçu gratuit. Un seul aperçu par commande : ensuite la commande est verrouillée. */
export async function startPreview(order: OrderRow) {
  requireDraft(order);
  assertReadyForPreview(order);
  await submitJob(order, "preview_image");
  touch(order.id, { status: "preview_pending" });
}

const failedKind = (order: OrderRow): JobKind | null =>
  order.status === "preview_failed" ? "preview_image" : order.status === "video_failed" ? "video" : null;

/** Le client peut-il encore relancer lui-même ? (Plafond d'essais : chaque essai coûte chez un vrai fournisseur.) */
export function canRetry(order: OrderRow): boolean {
  const kind = failedKind(order);
  return kind !== null && (latestJob(order.id, kind)?.attempt ?? 0) < getLimits().maxGenerationAttempts;
}

/**
 * Relance une génération en échec (sans nouveau paiement pour la vidéo).
 * `force` est réservé à l'administration : il passe outre le plafond d'essais.
 */
export async function retryGeneration(order: OrderRow, opts: { force?: boolean } = {}) {
  if (failedKind(order) && !opts.force && !canRetry(order)) throw new AppError("retry_limit", 429);
  if (order.status === "preview_failed") {
    await submitJob(order, "preview_image");
    touch(order.id, { status: "preview_pending" });
  } else if (order.status === "video_failed") {
    await submitJob(order, "video");
    touch(order.id, { status: "video_pending" });
  } else {
    throw new AppError("nothing_to_retry", 409);
  }
}

/** Interroge le fournisseur et met à jour un job. Renvoie la ligne à jour. */
export async function syncJob(job: JobRow): Promise<JobRow> {
  if (job.status === "completed" || job.status === "failed") return job;
  let snap;
  try {
    snap = await providerForJob(job.provider).poll(job.provider_job_id);
  } catch (e) {
    console.error("[generation] interrogation du fournisseur impossible", e);
    return job; // on réessaiera à la prochaine interrogation
  }
  const done = snap.status === "completed" || snap.status === "failed";
  const now = nowIso();
  db()
    .prepare(
      `UPDATE generation_jobs SET status = ?, progress = ?, result_file = ?, error_code = ?, error_message = ?,
        actual_cost_cents = ?, updated_at = ?, completed_at = ? WHERE id = ? AND status IN ('queued', 'processing')`
    )
    .run(snap.status, snap.progress, snap.resultFile ?? null, snap.errorCode ?? null, snap.errorMessage ?? null, snap.actualCostCents ?? null, now, done ? now : null, job.id);
  return db().prepare("SELECT * FROM generation_jobs WHERE id = ?").get(job.id) as unknown as JobRow;
}

/**
 * Met la commande à jour d'après l'état de son job en cours. Appelée à chaque consultation
 * (page du client, administration). En production, un worker ou un webhook du fournisseur
 * appellera la même fonction — la logique ne change pas.
 */
export async function syncOrder(order: OrderRow): Promise<OrderRow> {
  if (order.status !== "preview_pending" && order.status !== "video_pending") return order;
  const kind: JobKind = order.status === "preview_pending" ? "preview_image" : "video";
  const current = latestJob(order.id, kind);
  if (!current) {
    if (kind === "video") await failVideo(order.id);
    else touch(order.id, { status: "preview_failed" });
    return getOrderById(order.id)!;
  }
  const job = await syncJob(current);
  if (job.status === "completed") {
    if (kind === "video") {
      touch(order.id, { status: "video_ready" });
      await sendReadyEmail(getOrderById(order.id)!);
    } else {
      // Mise à jour gardée : si deux consultations arrivent ensemble, une seule « gagne » et alimente le compteur.
      const res = db().prepare("UPDATE orders SET status = 'preview_ready', updated_at = ? WHERE id = ? AND status = 'preview_pending'").run(nowIso(), order.id);
      // Compteur public : uniquement les vraies générations, jamais les simulations.
      if (res.changes === 1 && job.simulated === 0) addToAnimalCount(animalsOf(order.id).length);
    }
  } else if (job.status === "failed") {
    if (kind === "video") await failVideo(order.id);
    else touch(order.id, { status: "preview_failed" });
  }
  return getOrderById(order.id)!;
}

/**
 * Empêche deux actions sensibles simultanées sur la même commande (double clic, double onglet) :
 * sans cela, deux paiements ou deux générations pourraient partir. Verrou en mémoire, suffisant pour un
 * seul serveur ; avec plusieurs instances, utiliser un verrou en base et les clés d'idempotence du prestataire.
 */
const inFlight = new Set<string>();
export async function exclusive<T>(orderId: string, fn: () => Promise<T>): Promise<T> {
  if (inFlight.has(orderId)) throw new AppError("busy", 409);
  inFlight.add(orderId);
  try {
    return await fn();
  } finally {
    inFlight.delete(orderId);
  }
}

// ───────────────────────── paiement ─────────────────────────

const EMAIL_RE = /^[^\s@<>"]{1,64}@[^\s@<>"]{1,190}\.[a-z]{2,24}$/i;
const METHODS: PaymentMethod[] = ["apple_pay", "google_pay", "card"];

export function orderLink(token: string) {
  return `${env.appUrl}/commande/${token}`;
}

async function recordCharge(
  order: OrderRow,
  input: { method: PaymentMethod; email: string; items: { code: string; amountCents: number }[]; simulateDecline: boolean }
) {
  const pricing = getPricing();
  const provider = resolvePaymentProvider();
  const amount = input.items.reduce((sum, i) => sum + i.amountCents, 0);
  const result = await provider.charge({
    orderId: order.id,
    amountCents: amount,
    currency: pricing.currency,
    method: input.method,
    email: input.email,
    description: `MyPetMovie ${order.ref}`,
    // Le refus simulé n'existe que pour un fournisseur de test.
    simulateDecline: provider.test && input.simulateDecline,
  });
  const status = result.status === "succeeded" ? "succeeded" : "declined";
  db()
    .prepare(
      `INSERT INTO payments (id, order_id, provider, provider_payment_id, method, amount_cents, currency, status, items, is_test, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(newId(), order.id, provider.id, result.providerPaymentId, input.method, amount, pricing.currency, status, JSON.stringify(input.items), provider.test ? 1 : 0, nowIso());
  if (status !== "succeeded") throw new AppError("payment_declined", 402);
}

/** Paiement du film, puis lancement de la génération vidéo et e-mail de confirmation avec le lien sécurisé. */
export async function payForVideo(
  order: OrderRow,
  token: string,
  input: { email?: unknown; method?: unknown; upgrade4k?: unknown; simulateDecline?: unknown },
  opts: { realGeneration?: boolean } = {}
) {
  if (order.status !== "preview_ready") throw new AppError("order_not_payable", 409);
  const email = String(input.email ?? "").trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new AppError("email_invalid");
  const method = METHODS.find((m) => m === input.method);
  if (!method) throw new AppError("payment_method_invalid");

  const pricing = getPricing();
  const upgrade4k = Boolean(input.upgrade4k);
  const items = [{ code: "video", amountCents: pricing.videoCents }];
  if (upgrade4k) items.push({ code: "upgrade_4k", amountCents: pricing.upgrade4kCents });

  // On garde l'e-mail même si le paiement échoue, pour ne pas le redemander.
  touch(order.id, { email });
  await recordCharge(order, { method, email, items, simulateDecline: Boolean(input.simulateDecline) });

  touch(order.id, { paid_at: nowIso(), upgrade_4k: upgrade4k ? 1 : 0, status: "video_pending", link_token_enc: encrypt(token), share_id: randomBytes(12).toString("base64url"), real_generation: opts.realGeneration ? 1 : 0 });
  const paid = getOrderById(order.id)!;
  let launched = true;
  try {
    await submitJob(paid, "video");
  } catch (e) {
    console.error("[generation] lancement de la vidéo impossible", e);
    launched = false;
  }

  const t = createT(getMessages(paid.locale));
  await resolveEmailProvider().send({
    orderId: order.id,
    kind: "order_confirmation",
    to: email,
    subject: t("emails.confirmation.subject", { ref: order.ref }),
    body: t("emails.confirmation.body", { ref: order.ref, link: orderLink(token) }),
    link: orderLink(token),
  });
  // Après la confirmation, pour que les deux messages arrivent dans le bon ordre. Le client pourra relancer sans repayer.
  if (!launched) await failVideo(order.id);
}

/** Option 4K achetée après coup, depuis la page du film. */
export async function buyUpgrade4k(order: OrderRow, input: { method?: unknown; simulateDecline?: unknown }) {
  if (order.status !== "video_ready" || !order.email) throw new AppError("order_not_payable", 409);
  if (order.upgrade_4k === 1) throw new AppError("already_upgraded", 409);
  const method = METHODS.find((m) => m === input.method);
  if (!method) throw new AppError("payment_method_invalid");
  await recordCharge(order, {
    method,
    email: order.email,
    items: [{ code: "upgrade_4k", amountCents: getPricing().upgrade4kCents }],
    simulateDecline: Boolean(input.simulateDecline),
  });
  // Plus tard : lancer ici un job d'upscaling 4K chez le fournisseur. En simulation, on se contente de noter l'option.
  touch(order.id, { upgrade_4k: 1 });
}

/** Retrait gratuit du filigrane (ou remise), une fois le film payé. */
export function setWatermark(order: OrderRow, watermark: boolean) {
  if (!order.paid_at) throw new AppError("order_not_paid", 409);
  touch(order.id, { watermark: watermark ? 1 : 0 });
}

async function sendReadyEmail(order: OrderRow) {
  if (order.ready_email_sent === 1 || !order.email) return;
  // Verrou simple : on marque d'abord, pour ne jamais envoyer deux fois si deux requêtes arrivent ensemble.
  const res = db().prepare("UPDATE orders SET ready_email_sent = 1 WHERE id = ? AND ready_email_sent = 0").run(order.id);
  if (res.changes === 0) return;
  const token = order.link_token_enc ? decrypt(order.link_token_enc) : null;
  const link = token ? orderLink(token) : undefined;
  const t = createT(getMessages(order.locale));
  await resolveEmailProvider().send({
    orderId: order.id,
    kind: "video_ready",
    to: order.email,
    subject: t("emails.ready.subject", { ref: order.ref }),
    body: t("emails.ready.body", { ref: order.ref, link: link ?? "" }),
    link,
  });
}

/**
 * Passage en « film en échec » : un seul endroit, pour que le client soit toujours prévenu par e-mail.
 * (Les aperçus en échec ne déclenchent pas d'e-mail : à ce stade nous n'avons pas encore d'adresse.)
 */
async function failVideo(orderId: string) {
  touch(orderId, { status: "video_failed" });
  try {
    await sendFailureEmail(getOrderById(orderId)!);
  } catch (e) {
    // Une panne du service d'e-mail ne doit pas faire échouer la page de la commande.
    console.error("[e-mail] envoi de l'avis d'échec impossible", e);
  }
}

async function sendFailureEmail(order: OrderRow) {
  if (!order.email) return;
  // Un e-mail par essai en échec, jamais deux : on marque d'abord (même principe que sendReadyEmail).
  const attempt = latestJob(order.id, "video")?.attempt ?? 0;
  const res = db().prepare("UPDATE orders SET failure_email_attempt = ? WHERE id = ? AND failure_email_attempt < ?").run(attempt, order.id, attempt);
  if (res.changes === 0) return;
  const token = order.link_token_enc ? decrypt(order.link_token_enc) : null;
  const link = token ? orderLink(token) : undefined;
  const t = createT(getMessages(order.locale));
  // Si le plafond d'essais est atteint, on ne propose plus de relancer : la commande apparaît « à traiter » dans l'administration.
  const key = canRetry(order) ? "emails.failed" : "emails.failedFinal";
  await resolveEmailProvider().send({
    orderId: order.id,
    kind: "video_failed",
    to: order.email,
    subject: t(`${key}.subject`, { ref: order.ref }),
    body: t(`${key}.body`, { ref: order.ref, link: link ?? "" }),
    link,
  });
}

// ───────────────────────── suppression des données ─────────────────────────

/**
 * Ce que le client peut effacer lui-même, selon l'état de la commande :
 *   - "order"  : tout (création non payée) — photos, aperçu et commande disparaissent ;
 *   - "photos" : ses photos et l'aperçu, en gardant le film payé ;
 *   - null     : pas maintenant (génération en cours, ou film payé en échec : les photos servent à le refaire).
 */
export function erasePolicy(order: OrderRow): "order" | "photos" | null {
  if (order.status === "draft" || order.status === "preview_ready" || order.status === "preview_failed") return order.paid_at ? null : "order";
  if (order.status === "video_ready") return order.photos_deleted_at ? null : "photos";
  return null;
}

/** Fichiers privés d'une commande (jamais les médias publics du catalogue). */
function removePrivateFiles(orderId: string, opts: { keepVideo: boolean }) {
  storage.remove(`private/uploads/${orderId}`);
  const jobs = db().prepare("SELECT id, kind, result_file FROM generation_jobs WHERE order_id = ?").all(orderId) as unknown as Pick<JobRow, "id" | "kind" | "result_file">[];
  for (const job of jobs) {
    if (opts.keepVideo && job.kind === "video") continue;
    if (job.result_file?.startsWith("private/")) storage.remove(job.result_file);
    db().prepare("UPDATE generation_jobs SET result_file = NULL WHERE id = ?").run(job.id);
  }
  if (!opts.keepVideo) storage.remove(`private/generated/${orderId}`);
}

/**
 * Supprime entièrement une commande : fichiers, photos, animaux, paiements refusés, e-mails.
 * Les lignes de génération sont conservées sans leur fichier, pour que le suivi des coûts reste juste.
 * Peut être rejouée sans risque si une suppression précédente s'est arrêtée en chemin.
 */
function deleteOrder(orderId: string) {
  removePrivateFiles(orderId, { keepVideo: false });
  const now = nowIso();
  tx(() => {
    const d = db();
    d.prepare("DELETE FROM mock_provider_jobs WHERE id IN (SELECT provider_job_id FROM generation_jobs WHERE order_id = ?)").run(orderId);
    d.prepare(
      `UPDATE generation_jobs SET status = 'failed', error_code = 'order_deleted', completed_at = ?, updated_at = ?
       WHERE order_id = ? AND status IN ('queued', 'processing')`
    ).run(now, now, orderId);
    d.prepare("DELETE FROM emails WHERE order_id = ?").run(orderId);
    d.prepare("DELETE FROM orders WHERE id = ?").run(orderId); // animaux, photos et paiements suivent (ON DELETE CASCADE)
  });
}

/** Suppression demandée par le client. Renvoie ce qui a été effacé. */
export function eraseCustomerData(order: OrderRow): "order" | "photos" {
  const policy = erasePolicy(order);
  if (!policy) throw new AppError(order.photos_deleted_at ? "already_erased" : "erase_unavailable", 409);
  if (policy === "order") {
    deleteOrder(order.id);
    return "order";
  }
  removePrivateFiles(order.id, { keepVideo: true });
  db().prepare("DELETE FROM photos WHERE order_id = ?").run(order.id);
  touch(order.id, { photos_deleted_at: nowIso() });
  return "photos";
}

/**
 * Ménage automatique : supprime les créations jamais payées restées sans activité au-delà du délai
 * de conservation (brouillons, aperçus non suivis d'achat). Une commande payée n'est jamais touchée.
 */
export async function purgeUnpaid(now = Date.now()): Promise<number> {
  const cutoff = new Date(now - getLimits().unpaidRetentionDays * 86_400_000).toISOString();
  const stale = db().prepare("SELECT id FROM orders WHERE paid_at IS NULL AND updated_at < ?").all(cutoff) as { id: string }[];
  let removed = 0;
  for (const { id } of stale) {
    try {
      await exclusive(id, async () => {
        const order = getOrderById(id); // relue sous verrou : elle a pu être payée ou reprise entre-temps
        if (!order || order.paid_at || order.updated_at >= cutoff) return;
        deleteOrder(id);
        removed++;
      });
    } catch (e) {
      if (!(e instanceof AppError)) console.error("[ménage] suppression impossible", id, e);
    }
  }
  return removed;
}

let lastPurge = 0;
/** Lance le ménage au plus une fois par heure, à l'occasion d'une requête (en attendant une tâche planifiée). */
export async function maybePurge(now = Date.now()) {
  if (now - lastPurge < 3_600_000) return;
  lastPurge = now;
  try {
    await purgeUnpaid(now);
  } catch (e) {
    console.error("[ménage] échec", e);
  }
}

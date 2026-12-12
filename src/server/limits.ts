import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "./db";
import { env } from "./env";
import { AppError } from "./errors";
import { safeEqual, sign } from "./secrets";
import { getLimits } from "./settings";

/**
 * Garde-fous anti-abus : nombre de créations, de photos et d'aperçus gratuits par visiteur.
 *
 * Les compteurs vivent en base (table rate_limits), par « fenêtre fixe » : le premier passage ouvre une
 * fenêtre (une heure, un jour) ; au-delà du maximum, la demande est refusée jusqu'à la fin de la fenêtre.
 * Les clés sont des empreintes : aucune adresse réseau n'est stockée en clair.
 *
 * Limites connues, à traiter avec l'hébergement :
 *  - l'adresse du visiteur est lue dans l'en-tête posé par le serveur frontal (X-Forwarded-For) ; il faut
 *    donc un frontal de confiance qui l'écrase, sinon un client peut l'inventer ;
 *  - une protection contre les robots (défi, pare-feu applicatif) reste à ajouter devant le site.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export interface Rule {
  /** Nom du compteur + clé du visiteur. */
  bucket: string;
  max: number;
  windowMs: number;
  /** Code d'erreur renvoyé (traduit dans errors.<code>). */
  code: string;
}

/** Adresse réseau du visiteur, telle que transmise par le serveur frontal ; « local » en développement. */
export function clientAddress(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0].trim();
  return (forwarded || request.headers.get("x-real-ip")?.trim() || "local").slice(0, 80);
}

const bucket = (action: string, key: string) => `${action}:${sign(`limit:${key}`).slice(0, 32)}`;

function current(rule: Rule, now: number): number {
  const row = db().prepare("SELECT count, reset_at_ms AS resetAt FROM rate_limits WHERE bucket = ?").get(rule.bucket) as
    | { count: number; resetAt: number }
    | undefined;
  return row && row.resetAt > now ? row.count : 0;
}

/** Refuse (erreur 429) si l'une des règles est déjà au maximum. Ne compte rien. */
export function check(rules: Rule[], now = Date.now()) {
  for (const rule of rules) {
    if (current(rule, now) >= rule.max) throw new AppError(rule.code, 429);
  }
}

/** Compte un passage pour chaque règle. */
export function record(rules: Rule[], now = Date.now()) {
  const d = db();
  d.prepare("DELETE FROM rate_limits WHERE reset_at_ms <= ?").run(now);
  const upsert = d.prepare(
    `INSERT INTO rate_limits (bucket, count, reset_at_ms) VALUES (?, 1, ?)
     ON CONFLICT(bucket) DO UPDATE SET count = count + 1`
  );
  for (const rule of rules) upsert.run(rule.bucket, now + rule.windowMs);
}

/** Vérifie puis compte, en une fois. */
export function hit(rules: Rule[], now = Date.now()) {
  check(rules, now);
  record(rules, now);
}

/** Remet tous les compteurs à zéro (bouton de l'administration, tests). */
export function resetLimits() {
  db().exec("DELETE FROM rate_limits");
}

export function orderRules(address: string): Rule[] {
  return [{ bucket: bucket("order", address), max: getLimits().ordersPerHour, windowMs: HOUR, code: "too_many_orders" }];
}

export function uploadRules(address: string): Rule[] {
  return [{ bucket: bucket("upload", address), max: getLimits().uploadsPerHour, windowMs: HOUR, code: "too_many_uploads" }];
}

/** Aperçus gratuits : plafond par appareil (strict) et par adresse (plus large). */
export function previewRules(address: string, deviceId: string | null): Rule[] {
  const limits = getLimits();
  const rules: Rule[] = [{ bucket: bucket("preview-address", address), max: limits.previewsPerAddressDay, windowMs: DAY, code: "preview_limit" }];
  if (deviceId) rules.push({ bucket: bucket("preview-device", deviceId), max: limits.previewsPerDeviceDay, windowMs: DAY, code: "preview_limit" });
  return rules;
}

// ───────────────────────── appareil (cookie) ─────────────────────────

const DEVICE_COOKIE = "mpm_device";

/**
 * Identifiant d'appareil : valeur aléatoire signée, sans aucune donnée personnelle, qui sert uniquement
 * à compter les aperçus gratuits. Cookie strictement nécessaire au service (pas de suivi publicitaire).
 */
export function readDevice(request: Request): string | null {
  const raw = (request.headers.get("cookie") ?? "")
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${DEVICE_COOKIE}=`))
    ?.slice(DEVICE_COOKIE.length + 1);
  const [id, signature] = (raw ?? "").split(".");
  if (!id || !signature || !/^[\w-]{16,40}$/.test(id)) return null;
  return safeEqual(signature, sign(`device:${id}`)) ? id : null;
}

/** Renvoie l'appareil connu, ou en crée un avec l'en-tête Set-Cookie à joindre à la réponse. */
export function ensureDevice(request: Request): { id: string; setCookie: string | null } {
  const known = readDevice(request);
  if (known) return { id: known, setCookie: null };
  const id = randomBytes(16).toString("base64url");
  const cookie = `${DEVICE_COOKIE}=${id}.${sign(`device:${id}`)}; Path=/; Max-Age=${365 * 24 * 3600}; HttpOnly; SameSite=Lax${env.isProd ? "; Secure" : ""}`;
  return { id, setCookie: cookie };
}

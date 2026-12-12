import "server-only";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { db, newId, nowIso } from "./db";
import { env } from "./env";
import { AppError } from "./errors";
import { adminPassword, safeEqual, sha256 } from "./secrets";

/**
 * Comptes individuels du centre de contrôle.
 * - Chaque personne a son compte (e-mail + mot de passe, empreinte scrypt) ; les sessions sont enregistrées en base
 *   (jeton aléatoire dans un cookie HttpOnly, seule son empreinte est stockée) : déconnexion et révocation réelles.
 * - Premier démarrage : tant qu'aucun compte n'existe, le mot de passe d'installation (ADMIN_PASSWORD) permet de créer
 *   le compte propriétaire. Ce mot de passe partagé ne sert plus à se connecter en production dès qu'un compte existe ;
 *   en développement il reste utilisable (tests automatiques), l'acteur est alors « Installation ».
 * - Accès réseau : l'administration ne répond qu'aux requêtes locales (cette machine) tant que ADMIN_REMOTE_ACCESS
 *   ne vaut pas "true" (ou que l'hôte n'est pas listé dans ADMIN_ALLOWED_HOSTS). Voir docs/WORKSPACE.md.
 */

export type Role = "owner" | "member";
export interface Actor {
  id: string | null; // null = session d'installation
  name: string;
  email: string | null;
  role: Role;
}

const COOKIE = "mpm_admin";
const SESSION_HOURS = 12;
export const MIN_PASSWORD = 12;

// ───────── mots de passe ─────────
export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}
export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, n, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64url");
  const actual = scryptSync(password, Buffer.from(salt, "base64url"), expected.length, { N: Number(n), r: 8, p: 1 });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
/** Mot de passe provisoire lisible (affiché une seule fois au propriétaire, jamais stocké en clair). */
export const temporaryPassword = () => randomBytes(12).toString("base64url");

// ───────── limitation des essais ─────────
const attempts = new Map<string, { count: number; resetAt: number }>();
function throttle(key: string) {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.resetAt < now) return void attempts.set(key, { count: 1, resetAt: now + 10 * 60_000 });
  if (++entry.count > 8) throw new AppError("too_many_attempts", 429);
}

// ───────── accès réseau ─────────
const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\]|::1)(:\d+)?$/i;
const LOOPBACK_IP = /^(127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)$/;

/** Vrai si la requête vient de cette machine (ni tunnel, ni proxy, ni autre ordinateur). */
export function isLocalRequest(h: Headers): boolean {
  const host = h.get("host") ?? "";
  if (!LOOPBACK.test(host)) return false;
  // Un tunnel ou un proxy laisse des traces : on refuse dès qu'une adresse d'origine non locale apparaît.
  if (h.get("cf-connecting-ip") || h.get("cf-ray") || h.get("x-real-ip")) return false;
  const fwd = (h.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return fwd.every((ip) => LOOPBACK_IP.test(ip));
}

export function remoteAccessConfig() {
  const allowedHosts = (process.env.ADMIN_ALLOWED_HOSTS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return { enabled: process.env.ADMIN_REMOTE_ACCESS === "true", allowedHosts };
}

export function adminReachable(h: Headers): boolean {
  if (isLocalRequest(h)) return true;
  const cfg = remoteAccessConfig();
  if (!cfg.enabled) return false;
  if (!cfg.allowedHosts.length) return true;
  return cfg.allowedHosts.includes((h.get("host") ?? "").toLowerCase().replace(/:\d+$/, ""));
}

async function assertReachable() {
  if (!adminReachable(await headers())) throw new AppError("admin_remote_disabled", 403);
}

// ───────── comptes ─────────
interface UserRow { id: string; email: string; name: string; role: Role; password_hash: string; disabled_at: string | null; created_at: string; last_login_at: string | null }

export const countUsers = () => (db().prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number }).n;
const userByEmail = (email: string) => db().prepare("SELECT * FROM users WHERE email = ?").get(email.trim().toLowerCase()) as UserRow | undefined;
const userById = (id: string) => db().prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRow | undefined;

function validEmail(email: string) {
  const e = email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) || e.length > 200) throw new AppError("email_invalid");
  return e;
}
function validPassword(p: string) {
  if (typeof p !== "string" || p.length < MIN_PASSWORD || p.length > 200) throw new AppError("password_too_short");
  return p;
}

async function openSession(userId: string | null) {
  const token = randomBytes(32).toString("base64url");
  const now = nowIso();
  const expires = new Date(Date.now() + SESSION_HOURS * 3600_000);
  const ua = ((await headers()).get("user-agent") ?? "").slice(0, 200);
  db().prepare("INSERT INTO sessions (id, token_hash, user_id, created_at, expires_at, last_seen_at, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(newId(), sha256(token), userId, now, expires.toISOString(), now, ua);
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "strict", secure: env.isProd, path: "/", expires });
}

/** Connexion. Avec e-mail : compte individuel. Sans e-mail : mot de passe d'installation (voir en-tête). */
export async function login(input: { email?: string; password?: string }, clientKey: string) {
  await assertReachable();
  throttle(clientKey);
  const password = String(input.password ?? "");
  if (input.email) {
    const user = userByEmail(String(input.email));
    if (!user || user.disabled_at || !verifyPassword(password, user.password_hash)) throw new AppError("unauthorized", 401);
    attempts.delete(clientKey);
    db().prepare("UPDATE users SET last_login_at = ? WHERE id = ?").run(nowIso(), user.id);
    await openSession(user.id);
    audit({ id: user.id, name: user.name, email: user.email, role: user.role }, "auth.login", "Connexion");
    return;
  }
  if (env.isProd && countUsers() > 0) throw new AppError("unauthorized", 401);
  if (!safeEqual(password, adminPassword())) throw new AppError("unauthorized", 401);
  attempts.delete(clientKey);
  await openSession(null);
}

/** Premier démarrage : crée le compte propriétaire (uniquement s'il n'existe encore aucun compte). */
export async function setupOwner(input: { setupPassword?: string; name?: string; email?: string; password?: string }, clientKey: string) {
  await assertReachable();
  throttle(clientKey);
  if (countUsers() > 0) throw new AppError("setup_done", 409);
  if (!safeEqual(String(input.setupPassword ?? ""), adminPassword())) throw new AppError("unauthorized", 401);
  const name = String(input.name ?? "").trim().slice(0, 80);
  if (!name) throw new AppError("name_required");
  const user = createUserRow({ name, email: validEmail(String(input.email ?? "")), password: validPassword(String(input.password ?? "")), role: "owner" });
  await openSession(user.id);
  audit({ id: user.id, name, email: user.email, role: "owner" }, "team.setup", "Création du compte propriétaire");
}

function createUserRow(u: { name: string; email: string; password: string; role: Role }) {
  if (userByEmail(u.email)) throw new AppError("email_taken", 409);
  const id = newId(), now = nowIso();
  db().prepare("INSERT INTO users (id, email, name, role, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(id, u.email, u.name, u.role, hashPassword(u.password), now, now);
  return userById(id)!;
}

export async function logout() {
  const token = (await cookies()).get(COOKIE)?.value;
  if (token) db().prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256(token));
  (await cookies()).delete(COOKIE);
}

/** Personne connectée, ou null. Vérifie aussi l'accès réseau. */
export async function currentActor(): Promise<Actor | null> {
  if (!adminReachable(await headers())) return null;
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const s = db().prepare("SELECT id, user_id, expires_at FROM sessions WHERE token_hash = ?").get(sha256(token)) as { id: string; user_id: string | null; expires_at: string } | undefined;
  if (!s || Date.parse(s.expires_at) < Date.now()) return null;
  if (s.user_id === null) {
    // Session d'installation : refusée en production dès qu'un compte existe.
    if (env.isProd && countUsers() > 0) return null;
    return { id: null, name: "Installation", email: null, role: "owner" };
  }
  const u = userById(s.user_id);
  if (!u || u.disabled_at) return null;
  return { id: u.id, name: u.name, email: u.email, role: u.role };
}

export async function requireActor(role?: Role): Promise<Actor> {
  await assertReachable();
  const actor = await currentActor();
  if (!actor) throw new AppError("unauthorized", 401);
  if (role === "owner" && actor.role !== "owner") throw new AppError("forbidden", 403);
  return actor;
}

// ───────── équipe ─────────
export function listUsers() {
  return db().prepare("SELECT id, email, name, role, created_at AS createdAt, last_login_at AS lastLoginAt, disabled_at AS disabledAt FROM users ORDER BY created_at").all();
}

/** Le propriétaire crée un compte ; un mot de passe provisoire est renvoyé UNE fois, à transmettre en main propre. */
export function createUser(actor: Actor, input: { name?: string; email?: string; role?: string }) {
  const name = String(input.name ?? "").trim().slice(0, 80);
  if (!name) throw new AppError("name_required");
  const password = temporaryPassword();
  const user = createUserRow({ name, email: validEmail(String(input.email ?? "")), password, role: input.role === "owner" ? "owner" : "member" });
  audit(actor, "team.create", `Compte créé pour ${name}`, "user", user.id);
  return { user: { id: user.id, email: user.email, name: user.name, role: user.role }, temporaryPassword: password };
}

export function resetUserPassword(actor: Actor, id: string) {
  const u = userById(id);
  if (!u) throw new AppError("not_found", 404);
  const password = temporaryPassword();
  db().prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?").run(hashPassword(password), nowIso(), id);
  db().prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
  audit(actor, "team.reset_password", `Mot de passe réinitialisé pour ${u.name}`, "user", id);
  return { temporaryPassword: password };
}

export function setUserDisabled(actor: Actor, id: string, disabled: boolean) {
  const u = userById(id);
  if (!u) throw new AppError("not_found", 404);
  if (actor.id === id) throw new AppError("cannot_disable_self");
  if (disabled && u.role === "owner" && (db().prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'owner' AND disabled_at IS NULL").get() as { n: number }).n <= 1)
    throw new AppError("last_owner");
  db().prepare("UPDATE users SET disabled_at = ?, updated_at = ? WHERE id = ?").run(disabled ? nowIso() : null, nowIso(), id);
  if (disabled) db().prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
  audit(actor, disabled ? "team.disable" : "team.enable", `${disabled ? "Accès suspendu" : "Accès rétabli"} pour ${u.name}`, "user", id);
}

export function changeOwnPassword(actor: Actor, current: string, next: string) {
  if (!actor.id) throw new AppError("forbidden", 403);
  const u = userById(actor.id)!;
  if (!verifyPassword(String(current ?? ""), u.password_hash)) throw new AppError("unauthorized", 401);
  db().prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?").run(hashPassword(validPassword(String(next ?? ""))), nowIso(), u.id);
  audit(actor, "team.password", "Mot de passe modifié");
}

export function listSessions() {
  return db().prepare(
    `SELECT s.id, s.created_at AS createdAt, s.last_seen_at AS lastSeenAt, s.expires_at AS expiresAt, s.user_agent AS userAgent,
       COALESCE(u.name, 'Installation') AS userName FROM sessions s LEFT JOIN users u ON u.id = s.user_id
     WHERE s.expires_at > ? ORDER BY s.created_at DESC`
  ).all(nowIso());
}

// ───────── journal ─────────
export function audit(actor: Actor | null, action: string, summary: string, targetType?: string | null, targetId?: string | null, details?: unknown) {
  db().prepare("INSERT INTO audit_log (id, user_id, user_name, action, target_type, target_id, summary, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .run(newId(), actor?.id ?? null, actor?.name ?? "Système", action, targetType ?? null, targetId ?? null, summary.slice(0, 300), details === undefined ? null : JSON.stringify(details).slice(0, 8000), nowIso());
}

export function listAudit(filter: { targetType?: string; targetId?: string; limit?: number } = {}) {
  const where: string[] = [], args: string[] = [];
  if (filter.targetType) { where.push("target_type = ?"); args.push(filter.targetType); }
  if (filter.targetId) { where.push("target_id = ?"); args.push(filter.targetId); }
  return db().prepare(
    `SELECT id, user_name AS userName, action, target_type AS targetType, target_id AS targetId, summary, created_at AS createdAt
     FROM audit_log ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY created_at DESC LIMIT ${Math.min(500, filter.limit ?? 200)}`
  ).all(...args);
}

// ───────── commentaires ─────────
export function listComments(targetType: string, targetId: string) {
  return db().prepare(
    "SELECT id, user_id AS userId, user_name AS userName, body, created_at AS createdAt, edited_at AS editedAt FROM comments WHERE target_type = ? AND target_id = ? AND deleted_at IS NULL ORDER BY created_at"
  ).all(targetType, targetId);
}
export function addComment(actor: Actor, targetType: string, targetId: string, body: string) {
  const text = String(body ?? "").trim().slice(0, 4000);
  if (!text) throw new AppError("comment_empty");
  if (!/^[a-z_.-]{2,30}$/.test(targetType) || !targetId || targetId.length > 80) throw new AppError("invalid_target");
  const id = newId();
  db().prepare("INSERT INTO comments (id, target_type, target_id, user_id, user_name, body, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(id, targetType, targetId, actor.id, actor.name, text, nowIso());
  audit(actor, "comment.add", `Commentaire : ${text.slice(0, 80)}`, targetType, targetId);
  return id;
}
export function deleteComment(actor: Actor, id: string) {
  const c = db().prepare("SELECT user_id FROM comments WHERE id = ?").get(id) as { user_id: string | null } | undefined;
  if (!c) throw new AppError("not_found", 404);
  if (c.user_id !== actor.id && actor.role !== "owner") throw new AppError("forbidden", 403);
  db().prepare("UPDATE comments SET deleted_at = ? WHERE id = ?").run(nowIso(), id);
}

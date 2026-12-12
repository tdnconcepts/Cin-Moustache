import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { DEV_ADMIN_PASSWORD, DEV_SESSION_SECRET, env } from "./env";

/** Secret de session : obligatoire en production, valeur de secours en développement uniquement. */
export function sessionSecret(): string {
  if (env.sessionSecret.length >= 16) return env.sessionSecret;
  if (env.isProd) throw new Error("SESSION_SECRET manquant ou trop court (16 caractères minimum) en production.");
  return DEV_SESSION_SECRET;
}

export function adminPassword(): string {
  if (env.adminPassword) {
    if (env.isProd && env.adminPassword === DEV_ADMIN_PASSWORD)
      throw new Error("ADMIN_PASSWORD utilise la valeur de développement : changez-la en production.");
    return env.adminPassword;
  }
  if (env.isProd) throw new Error("ADMIN_PASSWORD manquant en production.");
  return DEV_ADMIN_PASSWORD;
}

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/** Jeton d'accès invité : 256 bits aléatoires, impossible à deviner. */
export const newAccessToken = () => randomBytes(32).toString("base64url");

export function sign(value: string): string {
  return createHmac("sha256", sessionSecret()).update(value).digest("base64url");
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(sha256(a));
  const y = Buffer.from(sha256(b));
  return timingSafeEqual(x, y);
}

const key = () => createHash("sha256").update(`enc:${sessionSecret()}`).digest();

export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString("base64url")).join(".");
}

export function decrypt(payload: string): string | null {
  try {
    const [iv, tag, data] = payload.split(".").map((p) => Buffer.from(p, "base64url"));
    const decipher = createDecipheriv("aes-256-gcm", key(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

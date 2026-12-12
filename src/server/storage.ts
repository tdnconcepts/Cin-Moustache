import "server-only";
import { mkdirSync, existsSync, statSync, createReadStream, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { env } from "./env";

/**
 * Stockage de fichiers par « clés ».
 *   - "private/..."  -> dossier de données privé (photos des clients, résultats générés, médias admin).
 *                       Jamais servi directement : uniquement via des routes qui vérifient l'accès.
 *   - "public/..."   -> fichiers du dossier public/ du site (médias du catalogue).
 * En production, ce module est le seul à remplacer pour passer à un stockage objet (S3, R2, ...).
 */

function resolveKey(key: string): string {
  const [scope, ...rest] = key.split("/");
  const base =
    scope === "private" ? env.dataDir : scope === "public" ? path.join(process.cwd(), "public") : null;
  if (!base) throw new Error(`Clé de stockage invalide : ${key}`);
  const full = path.resolve(base, ...rest);
  // Garde anti-traversée : le chemin résolu doit rester dans le dossier de base.
  if (full !== base && !full.startsWith(base + path.sep)) throw new Error("Chemin de stockage refusé");
  return full;
}

export const storage = {
  path: resolveKey,
  exists: (key: string) => existsSync(resolveKey(key)),
  write(key: string, data: Buffer) {
    const full = resolveKey(key);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, data);
  },
  remove(key: string) {
    rmSync(resolveKey(key), { force: true, recursive: true });
  },
};

const MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

/** Sert un fichier stocké, avec prise en charge des requêtes partielles (indispensable pour la vidéo sur iPhone). */
export function serveFile(
  key: string,
  request: Request,
  opts: { downloadName?: string; cache?: string } = {}
): Response {
  let full: string;
  try {
    full = resolveKey(key);
  } catch {
    return new Response("Not found", { status: 404 });
  }
  if (!existsSync(full)) return new Response("Not found", { status: 404 });
  const size = statSync(full).size;
  const headers = new Headers({
    "Content-Type": MIME[path.extname(full).toLowerCase()] ?? "application/octet-stream",
    "Accept-Ranges": "bytes",
    "Cache-Control": opts.cache ?? "private, no-store",
    "X-Content-Type-Options": "nosniff",
  });
  if (opts.downloadName) headers.set("Content-Disposition", `attachment; filename="${opts.downloadName}"`);

  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : size - 1;
    start = Math.max(0, start);
    end = Math.min(size - 1, end);
    if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
    headers.set("Content-Length", String(end - start + 1));
    const stream = Readable.toWeb(createReadStream(full, { start, end })) as ReadableStream;
    return new Response(stream, { status: 206, headers });
  }
  headers.set("Content-Length", String(size));
  return new Response(Readable.toWeb(createReadStream(full)) as ReadableStream, { status: 200, headers });
}

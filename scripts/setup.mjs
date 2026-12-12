/**
 * Préparation du poste de développement :
 *   1. crée .env.local à partir de .env.example (avec un secret de session aléatoire) s'il n'existe pas ;
 *   2. génère les médias provisoires s'ils sont absents (nécessite ffmpeg pour les clips vidéo).
 * La base de données se crée et se remplit toute seule au premier démarrage du site.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envFile = path.join(root, ".env.local");

if (!existsSync(envFile)) {
  const example = readFileSync(path.join(root, ".env.example"), "utf8");
  writeFileSync(envFile, example.replace(/^SESSION_SECRET=.*$/m, `SESSION_SECRET=${randomBytes(32).toString("hex")}`));
  console.log("✓ .env.local créé (mot de passe admin de développement : mypetmovie-dev)");
} else {
  console.log("• .env.local existe déjà : inchangé");
}

const sample = path.join(root, "public", "media", "templates", "roi-des-pistes", "film.mp4");
if (!existsSync(sample)) {
  const hasFfmpeg = spawnSync("ffmpeg", ["-version"], { stdio: "ignore" }).status === 0;
  console.log(hasFfmpeg ? "• Génération des médias provisoires (1 à 2 minutes)…" : "• ffmpeg introuvable : seules les affiches seront générées (pas de clips vidéo).");
  const args = ["scripts/generate-placeholders.mjs", ...(hasFfmpeg ? [] : ["--posters"])];
  const res = spawnSync(process.execPath, args, { cwd: root, stdio: "inherit" });
  if (res.status !== 0) process.exit(res.status ?? 1);
} else {
  console.log("• Médias provisoires déjà présents");
}

console.log("\nPrêt. Lancez :  npm run dev   puis ouvrez http://localhost:3000");

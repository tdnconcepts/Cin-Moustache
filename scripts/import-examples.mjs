/**
 * Convertit les images d'exemple (assets/examples-src/<slug>.png) en fichiers légers pour le site :
 *   public/media/templates/<slug>/example.webp   affiche d'exemple de l'aventure (720x1280)
 *   public/media/home/before-example.webp        la photo « avant » de la page d'accueil
 *   public/media/templates/<slug>/example.mp4    clip d'illustration (depuis assets/examples-src/<slug>.mp4, 540x960, muet)
 *
 *   node scripts/import-examples.mjs
 *
 * Ces images illustrent le service : elles ne proviennent pas de commandes de clients et sont
 * étiquetées « Exemple » sur le site. Les affiches dessinées (poster.webp) restent en place : la
 * simulation d'aperçu s'en sert, pour qu'un montage de test ne ressemble jamais à un vrai résultat.
 */
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import sharp from "sharp";

const root = path.resolve(import.meta.dirname, "..");
const src = path.join(root, "assets/examples-src");
const out = path.join(root, "public/media");

let count = 0;
for (const file of readdirSync(src).filter((f) => f.endsWith(".png"))) {
  const slug = file.replace(/\.png$/, "");
  const target = slug === "before" ? path.join(out, "home", "before-example.webp") : path.join(out, "templates", slug, "example.webp");
  if (slug !== "before" && !existsSync(path.dirname(target))) {
    console.warn(`! ${slug} : aucune aventure de ce nom, image ignorée`);
    continue;
  }
  mkdirSync(path.dirname(target), { recursive: true });
  await sharp(path.join(src, file)).resize(720, 1280, { fit: "cover" }).webp({ quality: 82 }).toFile(target);
  count++;
}
let clips = 0;
for (const file of readdirSync(src).filter((f) => f.endsWith(".mp4"))) {
  const slug = file.replace(/.mp4$/, "");
  const dir = path.join(out, "templates", slug);
  if (!existsSync(dir)) {
    console.warn(`! ${slug} : aucune aventure de ce nom, clip ignoré`);
    continue;
  }
  const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-i", path.join(src, file), "-t", "5",
    "-vf", "scale=540:960:force_original_aspect_ratio=increase,crop=540:960,fps=30", "-an",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "27", "-preset", "slow", "-movflags", "+faststart", path.join(dir, "example.mp4")], { stdio: "inherit" });
  if (r.status !== 0) throw new Error(`ffmpeg a échoué pour ${slug}`);
  clips++;
}
console.log(`${count} image(s) et ${clips} clip(s) d'exemple écrits dans public/media`);

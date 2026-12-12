/**
 * Fabrique les fichiers de marque à partir du logo (ticket + patte), sans aucun service externe :
 *   src/app/favicon.ico        16, 32 et 48 px
 *   src/app/icon.svg           icône vectorielle (navigateurs récents)
 *   src/app/apple-icon.png     180 px, fond crème (écran d'accueil iPhone)
 *   docs/identity/logo-sheet.png   planche de contrôle : le logo à plusieurs tailles et sur plusieurs fonds
 *
 *   node scripts/generate-brand.mjs
 *
 * L'image de partage (opengraph-image.png) utilise les polices du site : voir scripts/generate-og.mjs.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const root = path.resolve(import.meta.dirname, "..");
const C = { apricot: "#F2793A", ink: "#2A1B33", cream: "#FBF3E4", night: "#1E1329", paper: "#FFFAF1" };

const TICKET = "M8 4h24a4 4 0 0 1 4 4v8.5a3.5 3.5 0 0 0 0 7V32a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4v-8.5a3.5 3.5 0 0 0 0-7V8a4 4 0 0 1 4-4z";

/** Logo complet, tel qu'affiché dans l'en-tête (38 px et plus). */
export function markFull({ ticket = C.apricot, paw = C.ink } = {}) {
  return `<path d="${TICKET}" fill="${ticket}"/>
  <g fill="${paw}">
    <ellipse cx="20" cy="24.5" rx="6.2" ry="5"/>
    <ellipse cx="11.8" cy="18.5" rx="2.5" ry="3.2"/>
    <ellipse cx="16.8" cy="13.3" rx="2.5" ry="3.3"/>
    <ellipse cx="23.2" cy="13.3" rx="2.5" ry="3.3"/>
    <ellipse cx="28.2" cy="18.5" rx="2.5" ry="3.2"/>
  </g>`;
}

/**
 * Variante « petite taille » (onglet du navigateur) : le ticket occupe toute la surface,
 * les encoches sont plus franches et la patte plus grosse, pour rester lisible à 16 px.
 */
export function markSmall({ ticket = C.apricot, paw = C.ink } = {}) {
  return `<path d="M7 1h26a6 6 0 0 1 6 6v7.5a5.5 5.5 0 0 0 0 11V33a6 6 0 0 1-6 6H7a6 6 0 0 1-6-6v-7.500a5.5 5.5 0 0 0 0-11V7a6 6 0 0 1 6-6z" fill="${ticket}"/>
  <g fill="${paw}">
    <ellipse cx="20" cy="26.2" rx="7.6" ry="6.2"/>
    <ellipse cx="10.4" cy="19" rx="3.1" ry="3.8"/>
    <ellipse cx="16.2" cy="12" rx="3.1" ry="4"/>
    <ellipse cx="23.800" cy="12" rx="3.1" ry="4"/>
    <ellipse cx="29.6" cy="19" rx="3.1" ry="3.8"/>
  </g>`;
}

const svg = (inner, size = 40, bg) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 40 40">${bg ? `<rect width="40" height="40" fill="${bg}"/>` : ""}${inner}</svg>`;

const png = (inner, size, bg) => sharp(Buffer.from(svg(inner, size, bg)), { density: 72 * (size / 40) * 4 }).resize(size, size).png().toBuffer();

/** Conteneur .ico minimal : chaque image est un PNG (accepté par tous les navigateurs actuels). */
function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const entries = images.map(({ size, data }) => {
    const e = Buffer.alloc(16);
    e.writeUInt8(size, 0);
    e.writeUInt8(size, 1);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    return e;
  });
  return Buffer.concat([header, ...entries, ...images.map((i) => i.data)]);
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) await main();

async function main() {
// ── Icônes ───
const app = path.join(root, "src/app");
const sizes = [16, 32, 48];
await writeFile(path.join(app, "favicon.ico"), ico(await Promise.all(sizes.map(async (size) => ({ size, data: await png(markSmall(), size) })))));
await writeFile(path.join(app, "icon.svg"), svg(markSmall()) + "\n");

// Apple : pas de transparence, marge autour du logo (iOS arrondit lui-même les angles).
const appleMark = await png(markFull(), 132);
await sharp({ create: { width: 180, height: 180, channels: 4, background: C.cream } })
  .composite([{ input: appleMark, left: 24, top: 24 }])
  .png()
  .toFile(path.join(app, "apple-icon.png"));

// ── Planche de contrôle ────────────────────────────────────────────────
const backgrounds = [
  { name: "crème", bg: C.cream, full: {}, small: {} },
  { name: "nuit", bg: C.night, full: {}, small: {} },
  { name: "abricot", bg: C.apricot, full: { ticket: C.ink, paw: C.apricot }, small: { ticket: C.ink, paw: C.apricot } },
];
const cols = [16, 24, 32, 48, 96, 180];
const pad = 28;
const rowH = 180 + pad * 2;
const colX = [];
let x = pad;
for (const s of cols) {
  colX.push(x);
  x += s + pad;
}
const half = x;
const W = half * 2;
const H = rowH * backgrounds.length;
const layers = [];
for (const [r, b] of backgrounds.entries()) {
  layers.push({ input: { create: { width: W, height: rowH, channels: 4, background: b.bg } }, left: 0, top: r * rowH });
  for (const [c, s] of cols.entries()) {
    const top = r * rowH + pad + (180 - s);
    layers.push({ input: await png(markFull(b.full), s), left: colX[c], top });
    layers.push({ input: await png(markSmall(b.small), s), left: half + colX[c], top });
  }
}
await mkdir(path.join(root, "docs/identity"), { recursive: true });
await sharp({ create: { width: W, height: H, channels: 4, background: "#fff" } })
  .composite(layers)
  .png()
  .toFile(path.join(root, "docs/identity/logo-sheet.png"));

console.log("Icônes écrites dans src/app ; planche de contrôle : docs/identity/logo-sheet.png (gauche = logo complet, droite = variante petite taille)");
}

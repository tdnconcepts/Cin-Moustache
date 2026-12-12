/**
 * Image de partage (aperçu du lien sur WhatsApp, Facebook, iMessage…) : 1200 × 630, marque seule.
 * Volontairement sans animal ni affiche : tant que les vrais exemples de films n'existent pas,
 * on ne montre rien qui puisse passer pour un résultat.
 *
 * Le dessin est composé dans le navigateur de test pour utiliser exactement les polices du site.
 * Le serveur local doit tourner :   npm run dev   puis   node scripts/generate-og.mjs
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";
import { markFull } from "./generate-brand.mjs";

const root = path.resolve(import.meta.dirname, "..");
const base = process.env.APP_URL ?? "http://localhost:3000";
const fr = JSON.parse(await readFile(path.join(root, "messages/fr.json"), "utf8"));
const [line1, line2] = [fr.home.hero.title1, fr.home.hero.title2];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.goto(base, { waitUntil: "networkidle" });
await page.evaluate(
  ({ mark, line1, line2, free }) => {
    const star = (x, y, s, c) =>
      `<svg style="position:absolute;left:${x}px;top:${y}px" width="${s}" height="${s}" viewBox="0 0 24 24"><path fill="${c}" d="M12 3c.6 4.800 2.200 6.400 7 7-4.800.600-6.400 2.200-7 7-.600-4.800-2.200-6.400-7-7 4.800-.600 6.400-2.200 7-7z"/></svg>`;
    document.body.innerHTML = `
      <div style="position:fixed;inset:0;z-index:9999;background:#fbf3e4;overflow:hidden;font-family:var(--font-figtree),sans-serif;color:#2a1b33">
        <div style="position:absolute;right:-140px;top:-160px;width:560px;height:560px;border-radius:50%;background:#ebe3fb"></div>
        <div style="position:absolute;right:120px;bottom:-220px;width:420px;height:420px;border-radius:50%;background:#fbdcc4"></div>
        ${star(1010, 86, 64, "#f4c95d")}${star(900, 250, 34, "#b9a6e8")}${star(1090, 330, 44, "#f2793a")}${star(960, 450, 26, "#f4c95d")}
        <div style="position:absolute;left:84px;top:76px;display:flex;align-items:center;gap:22px">
          <svg width="92" height="92" viewBox="0 0 40 40">${mark}</svg>
          <span style="font-family:var(--font-fraunces),serif;font-variation-settings:'SOFT' 100;font-weight:600;font-size:62px;letter-spacing:-0.02em">MyPet<span style="color:#c9521a">Movie</span></span>
        </div>
        <div style="position:absolute;left:84px;top:232px;font-family:var(--font-fraunces),serif;font-variation-settings:'SOFT' 100;font-weight:600;font-size:86px;line-height:1.04;letter-spacing:-0.02em">
          ${line1}<br><span style="font-style:italic;color:#c9521a">${line2}</span>
        </div>
        <div style="position:absolute;left:84px;bottom:70px;display:flex;align-items:center;gap:14px;background:#2a1b33;color:#fbf3e4;border-radius:999px;padding:16px 30px;font-weight:700;font-size:28px">
          <span style="width:14px;height:14px;border-radius:50%;background:#f4c95d"></span>${free}
        </div>
      </div>`;
  },
  { mark: markFull(), line1, line2, free: fr.common.freePreview }
);
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(400);
const out = path.join(root, "src/app/opengraph-image.png");
await page.screenshot({ path: out, clip: { x: 0, y: 0, width: 1200, height: 630 } });
await browser.close();
console.log("Image de partage écrite : " + out);

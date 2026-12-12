/**
 * Capture d'écran rapide pour contrôler le rendu.
 *   node scripts/screenshot.mjs <url> <fichier.png> [mobile|desktop] [full|fold]
 * "full" = page entière ; "fold" (défaut) = premier écran seulement.
 */
import { chromium, devices } from "@playwright/test";

const [url, out, mode = "desktop", full] = process.argv.slice(2);
const browser = await chromium.launch();
const context = await browser.newContext(
  mode === "mobile" ? { ...devices["iPhone 13"], reducedMotion: "reduce" } : { viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" }
);
const page = await context.newPage();
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(url, { waitUntil: "networkidle" });
if (full === "full") {
  // Fait défiler la page pour déclencher le chargement différé des images.
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 500) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 80));
    }
    window.scrollTo(0, 0);
  });
}
await page.waitForTimeout(900);
await page.screenshot({ path: out, fullPage: full === "full" });
if (errors.length) console.log("Erreurs console :\n" + errors.join("\n"));
await browser.close();

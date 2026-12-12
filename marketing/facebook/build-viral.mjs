/**
 * Pub « virale » (9:16, 15 s) + variante 4:5 : montage plein écran des films d'exemple, coupé sur le rythme.
 *
 *   node marketing/facebook/build-viral.mjs
 *
 * 0 → 1,24 s : la photo de l'animal en plein écran (« Votre animal… »), puis elle file dans un polaroïd
 * « Votre animal » qui reste en haut à gauche ; 15 plans de films d'exemple, de plus en plus rapides, calés sur
 * les temps de music.mp3 (reprise de la musique à 24,38 s du morceau) ; plan final ; écran de fin.
 * Mêmes polices, couleurs et méthode de rendu que build.mjs. Bruitages : audio.mjs avec SCENE=viral.
 * Zones utiles : textes entre y=290 et y=1250 (interface des Reels en bas, recadrage 4:5 = y 285→1635).
 */
import { chromium } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROJECT = path.resolve(HERE, "../..");
const SRC = path.join(PROJECT, "assets/examples-src");
const OUT = path.join(HERE, "out");
const TMP = path.join(OUT, "tmp-viral");
const MUSIC = path.join(HERE, "music.mp3");
const MUSIC_START = 24.38; // la pause du morceau tombe sur l'accroche, la reprise sur le premier plan
const W = 1080, H = 1920, FPS = 30, TOTAL = 15;
const D = 1.24, B = 0.4006; // reprise de la musique (dans la vidéo), durée d'un temps

// [slug, légende, nombre de temps]
const SHOTS = [
  ["roi-des-pistes", "Champion de ski", 2],
  ["surfeur-de-l-extreme", "Surfeur", 2],
  ["mission-espace", "Astronaute", 2],
  ["pompier-de-choc", "Pompier", 2],
  ["star-du-foot", "Star du foot", 2],
  ["sa-majeste", "Sa Majesté", 2],
  ["grand-chef", "Grand chef", 2],
  ["bienvenue-au-far-west", "Cow-boy", 1],
  ["mission-noel", "Mission Noël", 1],
  ["roi-de-la-danse", "Roi de la danse", 1],
  ["super-compagnon", "Super-héros", 1],
  ["agents-secrets", "Agent secret", 1],
  ["joyeux-anniversaire", "Roi de la fête", 1],
  ["sur-mesure", "Artiste", 1],
  ["dj-superstar", "", 4], // plan final
];

function ff(args) {
  const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", ...args], { stdio: "inherit" });
  if (r.status !== 0) throw new Error("ffmpeg a échoué : " + args.join(" "));
}
const url = (p) => pathToFileURL(p).href;

rmSync(TMP, { recursive: true, force: true });
mkdirSync(path.join(TMP, "frames"), { recursive: true });

// Plans : début et fin dans la vidéo, images extraites du clip (plein écran 1080x1920).
let t0 = D;
const shots = SHOTS.map(([slug, label, beats]) => {
  const start = t0, end = t0 + beats * B;
  t0 = end;
  const dir = path.join(TMP, "clip-" + slug);
  mkdirSync(dir);
  ff(["-ss", "0.9", "-i", path.join(SRC, `${slug}.mp4`), "-t", String(end - start + 0.2),
    "-vf", `fps=${FPS},scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}`, "-q:v", "3", path.join(dir, "%04d.jpg")]);
  return { slug, label, start, end, frames: readdirSync(dir).sort().map((f) => url(path.join(dir, f))) };
});
const END = t0; // début de l'écran de fin

const PAW = `<svg viewBox="0 0 40 40"><path d="M8 4h24a4 4 0 0 1 4 4v8.5a3.5 3.5 0 0 0 0 7V32a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4v-8.5a3.5 3.5 0 0 0 0-7V8a4 4 0 0 1 4-4z" fill="#F2793A"/><g fill="#2A1B33"><ellipse cx="20" cy="24.5" rx="6.2" ry="5"/><ellipse cx="11.8" cy="18.5" rx="2.5" ry="3.2"/><ellipse cx="16.8" cy="13.3" rx="2.5" ry="3.3"/><ellipse cx="23.2" cy="13.3" rx="2.5" ry="3.3"/><ellipse cx="28.2" cy="18.5" rx="2.5" ry="3.2"/></g></svg>`;
const fonts = (name, file, range) => `@font-face{font-family:${name};font-weight:100 900;src:url(${url(path.join(HERE, "fonts", file))});unicode-range:${range}}`;
const LATIN = "U+0000-00FF,U+2000-206F,U+20AC", EXT = "U+0100-02FF";

// Polaroïd : 300 px de large, photo 268x335 (4:5) ; la photo plein écran vient s'y loger.
const PX = 44, PY = 300, PW = 300, PAD = 16, IW = PW - 2 * PAD;

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
${fonts("F", "fraunces-latin.woff2", LATIN)}${fonts("F", "fraunces-latin-ext.woff2", EXT)}
${fonts("S", "figtree-latin.woff2", LATIN)}${fonts("S", "figtree-latin-ext.woff2", EXT)}
*{margin:0;box-sizing:border-box}
html,body{width:${W}px;height:${H}px;overflow:hidden}
body{font-family:S;color:#2a1b33;background:#2a1b33;position:relative}
#clipwrap{position:absolute;inset:0;overflow:hidden}
#clip{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.shade{position:absolute;left:0;right:0;pointer-events:none}
#shadeTop{top:0;height:620px;background:linear-gradient(rgb(20 12 26/.55),rgb(20 12 26/0))}
#shadeBot{bottom:0;height:900px;background:linear-gradient(rgb(20 12 26/0),rgb(20 12 26/.5))}
#flash{position:absolute;inset:0;background:#fff;opacity:0}
#photo{position:absolute;left:0;top:0;width:${W}px;height:${H}px;object-fit:cover;transform-origin:0 0}
#hook1{position:absolute;left:0;right:0;top:360px;text-align:center;font-family:F;font-weight:700;font-size:120px;color:#fff;letter-spacing:-.02em;text-shadow:0 6px 30px rgb(0 0 0/.45)}
#hook2{position:absolute;left:50%;top:1110px;white-space:nowrap;background:#f2793a;font-family:F;font-weight:700;font-size:92px;padding:18px 48px;border-radius:30px;box-shadow:0 10px 0 #2a1b33}
#pola{position:absolute;left:${PX}px;top:${PY}px;width:${PW}px;background:#fff;padding:${PAD}px ${PAD}px 0;border-radius:10px;box-shadow:0 18px 40px rgb(0 0 0/.4);transform-origin:50% 0}
#pola img{display:block;width:100%;aspect-ratio:4/5;object-fit:cover;object-position:50% 40%;border-radius:3px}
#pola p{font-family:F;font-weight:700;font-style:italic;text-align:center;font-size:40px;padding:8px 0 12px;white-space:nowrap}
#arrow{position:absolute;left:${PX + 190}px;top:${PY + 420}px;width:170px;height:150px;overflow:visible}
#arrow path{fill:none;stroke-linecap:round;stroke-linejoin:round}
#legal{position:absolute;z-index:5;top:300px;right:40px;font-size:22px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#fff;opacity:.85;text-shadow:0 2px 10px rgb(0 0 0/.5)}
#cap{position:absolute;left:50%;top:1060px;white-space:nowrap;background:#fbf3e4;font-family:F;font-weight:700;font-size:96px;padding:16px 46px;border-radius:28px;box-shadow:0 10px 0 #f2793a,0 24px 50px rgb(0 0 0/.35)}
#hero{position:absolute;left:0;right:0;top:920px;text-align:center}
#hero div{font-family:F;font-weight:700;font-size:128px;line-height:1;color:#fff;letter-spacing:-.02em;text-shadow:0 6px 30px rgb(0 0 0/.5)}
#hero div:last-child{display:inline-block;margin-top:24px;color:#2a1b33;background:#f2793a;padding:14px 46px;border-radius:30px;font-size:104px;box-shadow:0 10px 0 #2a1b33;text-shadow:none}
#end{position:absolute;z-index:6;inset:0;background:#f2793a;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:54px;text-align:center;padding-bottom:120px}
#logo{display:flex;align-items:center;gap:26px}
#logo svg{width:150px;height:150px}
#logo svg path{fill:#fbf3e4}
#logo span{font-family:F;font-weight:700;font-size:116px;letter-spacing:-.02em}
#logo span i{font-style:normal;color:#fbf3e4}
#endline{font-family:F;font-weight:700;font-size:96px;line-height:1.05;max-width:900px}
#cta{background:#2a1b33;color:#fbf3e4;border-radius:99px;padding:32px 66px;font-weight:800;font-size:58px}
#endsub{font-size:42px;font-weight:700}
</style></head><body>
<div id="clipwrap"><img id="clip" src="${shots[0].frames[0]}"></div>
<div class="shade" id="shadeTop"></div><div class="shade" id="shadeBot"></div>
<p id="legal">Images d'illustration</p>
<p id="cap"></p>
<div id="hero"><div>Votre animal.</div><div>La star du film.</div></div>
<svg id="arrow" viewBox="0 0 170 150"><path id="arrowbg" style="stroke:#fbf3e4;stroke-width:20" d="M15 10 C 20 100, 80 130, 150 110 M122 92 L152 108 L134 138"/><path id="arrowpath" style="stroke:#c9521a;stroke-width:9" d="M15 10 C 20 100, 80 130, 150 110 M122 92 L152 108 L134 138"/></svg>
<div id="pola"><img src="${url(path.join(SRC, "before.png"))}"><p>Votre animal</p></div>
<img id="photo" src="${url(path.join(SRC, "before.png"))}">
<p id="hook1">Votre animal…</p>
<p id="hook2">…devient la star !</p>
<div id="flash"></div>
<div id="end"><div id="logo">${PAW}<span>MyPet<i>Movie</i></span></div><p id="endline">Le film de votre animal</p><p id="cta">Créer son film →</p><p id="endsub">Aperçu offert · Sans compte</p></div>
<script>
const SHOTS = ${JSON.stringify(shots)};
const D = ${D}, B = ${B}, END = ${END};
const clamp = (x) => Math.max(0, Math.min(1, x));
const p = (t, a, b) => clamp((t - a) / (b - a));
const io = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const out = (x) => 1 - Math.pow(1 - x, 3);
const back = (x) => { const c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
const lerp = (a, b, x) => a + (b - a) * x;
const $ = (id) => document.getElementById(id);
const set = (id, css) => Object.assign($(id).style, css);
// zone 4:5 de la photo (object-position 50% 40%) dans l'écran, pour qu'elle tombe pile dans le polaroïd
const CROP_TOP = 226, CROP_BOTTOM = 344, S = ${IW} / ${W};

window.renderAt = async (t) => {
  const decodes = [];
  // ── Accroche : la photo en plein écran, léger zoom, deux textes
  const fly = io(p(t, D, D + 0.38));
  const zoom = lerp(1.0, 1.06, p(t, 0, D));
  if (t < D + 0.38) {
    const s = lerp(zoom, S, fly);
    const tx = lerp(-(zoom - 1) * ${W} / 2, ${PX + PAD}, fly), ty = lerp(-(zoom - 1) * ${H} / 2, ${PY + PAD} - CROP_TOP * S, fly);
    set("photo", { display: "block", transform: "translate(" + tx + "px," + ty + "px) scale(" + s + ") rotate(" + lerp(0, -5, fly) + "deg)",
      clipPath: "inset(" + (CROP_TOP * fly) + "px 0 " + (CROP_BOTTOM * fly) + "px 0 round " + (12 / S * fly) + "px)" });
  } else set("photo", { display: "none" });
  const h1 = back(p(t, 0.08, 0.42)), h2 = back(p(t, 0.55, 0.9)), hOut = p(t, D - 0.06, D + 0.08);
  set("hook1", { opacity: clamp(h1 * 2) * (1 - hOut), transform: "scale(" + lerp(0.5, 1, h1) + ")" });
  set("hook2", { opacity: clamp(h2 * 2) * (1 - hOut), transform: "translateX(-50%) scale(" + lerp(0.4, 1, h2) + ") rotate(-3deg)" });

  // ── Polaroïd « Votre animal » : apparaît quand la photo s'y pose, se balance doucement
  const land = p(t, D + 0.3, D + 0.42), settle = back(p(t, D + 0.3, D + 0.7));
  set("pola", { opacity: land, transform: "rotate(" + (-5 + Math.sin(t * 3) * 1.5) + "deg) scale(" + lerp(1.08, 1, clamp(settle)) + ")" });
  const draw = io(p(t, D + 0.6, D + 1.0)), len = 330;
  set("arrowpath", { strokeDasharray: len, strokeDashoffset: len * (1 - draw) });
  set("arrowbg", { strokeDasharray: len, strokeDashoffset: len * (1 - draw) });
  set("arrow", { opacity: draw > 0 ? 1 : 0 });

  // ── Plans plein écran, coupés sur les temps, avec « coup de zoom » à chaque coupe
  let i = SHOTS.findIndex((s) => t >= s.start && t < s.end);
  if (i < 0) i = t < D ? 0 : SHOTS.length - 1;
  const sh = SHOTS[i], local = Math.max(0, t - sh.start), last = i === SHOTS.length - 1;
  const src = sh.frames[Math.min(sh.frames.length - 1, Math.floor(local * 30))];
  if ($("clip").getAttribute("src") !== src) { $("clip").setAttribute("src", src); decodes.push($("clip").decode().catch(() => {})); }
  const punch = 1 - out(p(local, 0, 0.22));
  const tilt = last ? 0 : (i % 2 ? 1 : -1) * 1.2 * punch;
  const slow = last ? 0.06 * p(t, sh.start, sh.end) : 0;
  set("clip", { transform: "scale(" + (1.0 + 0.16 * punch + slow) + ") rotate(" + tilt + "deg)" });
  // flash blanc à la reprise et un plan sur deux au début
  const fl = t >= D ? Math.max(1 - p(t, D, D + 0.18), i < 7 && i % 2 === 0 ? 0.5 * (1 - p(local, 0, 0.12)) : 0, last ? 0.6 * (1 - p(local, 0, 0.15)) : 0) : 0;
  set("flash", { opacity: fl });
  set("shadeTop", { opacity: t >= D ? 1 : 0.7 });

  // Légende du plan
  const c = back(p(local, 0.02, 0.24));
  $("cap").textContent = sh.label;
  set("cap", { opacity: t >= D && sh.label ? clamp(c * 2) : 0, transform: "translateX(-50%) scale(" + lerp(0.5, 1, c) + ") rotate(" + (i % 2 ? 2.5 : -2.5) + "deg)" });

  // Plan final : « Votre animal. La star du film. »
  const k1 = back(p(t, sh.start + 0.05, sh.start + 0.4)), k2 = back(p(t, sh.start + 2 * B, sh.start + 2 * B + 0.35));
  const heroOn = last ? 1 : 0;
  set("hero", { opacity: heroOn });
  $("hero").children[0].style.cssText = "opacity:" + clamp(k1 * 2) + ";transform:scale(" + lerp(0.5, 1, k1) + ")";
  $("hero").children[1].style.cssText = "opacity:" + clamp(k2 * 2) + ";transform:scale(" + lerp(0.4, 1, k2) + ") rotate(-3deg)";

  // ── Écran de fin : cercle abricot qui part du polaroïd
  const wipe = io(p(t, END, END + 0.5));
  set("end", { clipPath: "circle(" + (wipe * 160) + "% at ${PX + PW / 2}px ${PY + 200}px)" });
  [["logo", END + 0.3], ["endline", END + 0.5], ["cta", END + 0.7], ["endsub", END + 0.9]].forEach(([id, a]) => {
    const k = back(p(t, a, a + 0.4));
    set(id, { transform: "translateY(" + lerp(60, 0, clamp(k)) + "px) scale(" + lerp(0.85, 1, k) + ")", opacity: clamp(k * 2) });
  });
  const pulse = 1 + 0.04 * Math.max(0, Math.sin((t - END - 1.2) * Math.PI / B)) * (t > END + 1.2 ? 1 : 0);
  $("cta").style.transform += " scale(" + pulse + ")";
  set("legal", { opacity: 0.85 * (1 - wipe) });
  await Promise.all(decodes);
};
</script></body></html>`;

const page_ = path.join(TMP, "scene.html");
writeFileSync(page_, html);

const browser = await chromium.launch({ args: ["--allow-file-access-from-files"] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
await page.goto(url(page_));
await page.evaluate(() => document.fonts.ready);
await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
const n = TOTAL * FPS;
for (let f = 0; f < n; f++) {
  await page.evaluate((t) => window.renderAt(t), f / FPS);
  await page.screenshot({ path: path.join(TMP, "frames", String(f).padStart(4, "0") + ".jpg"), type: "jpeg", quality: 92 });
  if (f % 60 === 0) process.stdout.write(`\r${Math.round((f / n) * 100)} %`);
}
await browser.close();
process.stdout.write("\r100 %\n");

// Son : music.mp3 (Pixabay, voir MUSIC-LICENSE.md) à partir de la pause du morceau + bruitages SCENE=viral.
if (!existsSync(MUSIC)) throw new Error("music.mp3 manquant (voir MUSIC-LICENSE.md)");
const SFX = path.join(TMP, "sfx.wav");
const r = spawnSync(process.execPath, [path.join(HERE, "audio.mjs"), SFX, String(TOTAL)], {
  stdio: "inherit", env: { ...process.env, STEM: "sfx", SCENE: "viral" },
});
if (r.status !== 0) throw new Error("audio.mjs a échoué");
const main = path.join(OUT, "mypetmovie-viral-9x16.mp4");
ff(["-framerate", String(FPS), "-i", path.join(TMP, "frames", "%04d.jpg"), "-ss", String(MUSIC_START), "-i", MUSIC, "-i", SFX,
  "-filter_complex",
  `[1:a]atrim=0:${TOTAL},asetpts=PTS-STARTPTS,loudnorm=I=-16:TP=-2,afade=in:d=0.04,afade=out:st=${TOTAL - 1.3}:d=1.3[m];` +
  `[2:a]volume=1.6[s];[m][s]amix=inputs=2:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,volume=1.12,alimiter=limit=0.78:level=false[a]`,
  "-map", "0:v", "-map", "[a]", "-t", String(TOTAL),
  "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-preset", "slow", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", main]);
ff(["-i", main, "-vf", `crop=${W}:1350:0:${(H - 1350) / 2}`, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-preset", "slow",
  "-c:a", "copy", "-movflags", "+faststart", path.join(OUT, "mypetmovie-viral-4x5.mp4")]);
rmSync(TMP, { recursive: true, force: true });
console.log(`OK ${TOTAL} s — ${shots.length} plans, écran de fin à ${END.toFixed(2)} s`);

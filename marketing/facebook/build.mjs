/**
 * Vidéo publicitaire Facebook / Instagram en motion design (9:16, 17 s) + variante fil d'actualité (4:5).
 *
 *   node marketing/facebook/build.mjs
 *
 * Chaque image est dessinée en HTML (polices et couleurs du site) puis capturée par Playwright, 30 fois par
 * seconde ; ffmpeg assemble le tout. Les aventures utilisent marketing/facebook/clips/<slug>.mp4 (clip animé)
 * s'il existe, sinon l'image fixe assets/examples-src/<slug>.png avec un lent zoom.
 * Son : bande-son originale synthétisée par audio.mjs (musique + bruitages), ou marketing/facebook/music.mp3
 * s'il existe (uniquement une musique libre d'usage commercial).
 *
 * Zones utiles : les textes restent entre y=290 et y=1250 (interface des Reels en bas, recadrage 4:5 = y 285→1635).
 */
import { chromium } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROJECT = path.resolve(HERE, "../..");
const STILLS = path.join(PROJECT, "assets/examples-src");
const CLIPS = path.join(HERE, "clips");
const OUT = path.join(HERE, "out");
const TMP = path.join(OUT, "tmp");
const MUSIC = path.join(HERE, "music.mp3");
const W = 1080, H = 1920, FPS = 30, TOTAL = 17;

// Aventures du carrousel (la dernière sert au plan « Recevez son film »).
const ADVENTURES = [
  ["roi-des-pistes", "Le roi des pistes"],
  ["surfeur-de-l-extreme", "Surfeur de l'extrême"],
  ["mission-espace", "Mission espace"],
  ["pompier-de-choc", "Pompier de choc"],
  ["star-du-foot", "La star du foot"],
  ["sa-majeste", "Sa Majesté"],
  ["dj-superstar", "DJ superstar"],
];

function ff(args) {
  const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", ...args], { stdio: "inherit" });
  if (r.status !== 0) throw new Error("ffmpeg a échoué : " + args.join(" "));
}
const url = (p) => pathToFileURL(p).href;

rmSync(TMP, { recursive: true, force: true });
mkdirSync(path.join(TMP, "frames"), { recursive: true });

// Clips animés éventuels : découpés en images (720x1280) pour un rendu image par image exact.
const media = ADVENTURES.map(([slug, title]) => {
  const clip = path.join(CLIPS, `${slug}.mp4`);
  if (!existsSync(clip)) return { slug, title, still: url(path.join(STILLS, `${slug}.png`)), frames: [] };
  const dir = path.join(TMP, "clip-" + slug);
  mkdirSync(dir);
  ff(["-ss", "0.3", "-i", clip, "-t", "4", "-vf", `fps=${FPS},scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280`, "-q:v", "3", path.join(dir, "%04d.jpg")]);
  return { slug, title, still: null, frames: readdirSync(dir).sort().map((f) => url(path.join(dir, f))) };
});

const PAW = `<svg viewBox="0 0 40 40"><path d="M8 4h24a4 4 0 0 1 4 4v8.5a3.5 3.5 0 0 0 0 7V32a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4v-8.5a3.5 3.5 0 0 0 0-7V8a4 4 0 0 1 4-4z" fill="#F2793A"/><g fill="#2A1B33"><ellipse cx="20" cy="24.5" rx="6.2" ry="5"/><ellipse cx="11.8" cy="18.5" rx="2.5" ry="3.2"/><ellipse cx="16.8" cy="13.3" rx="2.5" ry="3.3"/><ellipse cx="23.2" cy="13.3" rx="2.5" ry="3.3"/><ellipse cx="28.2" cy="18.5" rx="2.5" ry="3.2"/></g></svg>`;
const fonts = (name, file, range) => `@font-face{font-family:${name};font-weight:100 900;src:url(${url(path.join(HERE, "fonts", file))});unicode-range:${range}}`;
const LATIN = "U+0000-00FF,U+2000-206F,U+20AC", EXT = "U+0100-02FF";

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
${fonts("F", "fraunces-latin.woff2", LATIN)}${fonts("F", "fraunces-latin-ext.woff2", EXT)}
${fonts("S", "figtree-latin.woff2", LATIN)}${fonts("S", "figtree-latin-ext.woff2", EXT)}
*{margin:0;box-sizing:border-box}
html,body{width:${W}px;height:${H}px;overflow:hidden}
body{font-family:S;color:#2a1b33;background:#fbf3e4;position:relative}
.glow{position:absolute;width:1400px;height:1400px;left:-160px;top:420px;border-radius:50%;background:radial-gradient(circle,#fbdcc4 0%,rgba(251,220,196,0) 62%)}
.legal{position:absolute;top:292px;left:0;right:0;text-align:center;font-size:24px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#5d4b68;opacity:.75}
.title{position:absolute;left:60px;right:60px;top:350px;text-align:center;will-change:transform,opacity}
.hook{font-family:F;font-weight:700;font-size:136px;line-height:1.0;letter-spacing:-.02em}
.hook em{color:#c9521a}
.step{display:flex;align-items:center;justify-content:center;gap:26px;font-family:F;font-weight:700;font-size:76px;line-height:1.05;letter-spacing:-.01em}
.step b{flex:none;width:104px;height:104px;border-radius:50%;background:#f2793a;display:flex;align-items:center;justify-content:center;font-size:64px;box-shadow:0 6px 0 #2a1b33}
#card{position:absolute;left:230px;top:600px;width:620px;height:1102px;border-radius:44px;overflow:hidden;background:#2a1b33;box-shadow:0 30px 70px rgb(42 27 51/.3);transform-origin:50% 40%}
#strip{position:absolute;inset:0;display:flex}
.item{flex:none;width:620px;height:1102px;overflow:hidden;position:relative}
.item img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
#chip{position:absolute;right:28px;top:28px;background:#fbf3e4;border-radius:99px;padding:12px 26px;font-weight:800;font-size:34px;box-shadow:0 6px 18px rgb(0 0 0/.25)}
#player{position:absolute;left:28px;right:28px;bottom:30px;display:flex;align-items:center;gap:18px;color:#fff;font-weight:800;font-size:30px}
#player .play{width:64px;height:64px;border-radius:50%;background:#f2793a;display:flex;align-items:center;justify-content:center}
#player .track{flex:1;height:10px;border-radius:9px;background:rgb(255 255 255/.35);overflow:hidden}
#player .fill{height:100%;background:#f2793a;width:0}
#pola{position:absolute;left:0;top:0;width:520px;background:#fff;padding:22px 22px 0;border-radius:12px;box-shadow:0 22px 50px rgb(42 27 51/.28);transform-origin:50% 50%}
#pola img{display:block;width:100%;aspect-ratio:4/5;object-fit:cover;object-position:50% 40%;border-radius:4px}
#pola p{font-family:F;font-weight:700;font-style:italic;text-align:center;font-size:58px;padding:14px 0 20px}
#arrow{position:absolute;left:120px;top:950px;width:220px;height:200px;overflow:visible}
#arrow path{fill:none;stroke:#c9521a;stroke-width:10;stroke-linecap:round;stroke-linejoin:round}
.pill{position:absolute;left:50%;white-space:nowrap;border-radius:40px;font-weight:800;box-shadow:0 14px 34px rgb(42 27 51/.3)}
#offer1{top:1010px;background:#f2793a;font-family:F;font-weight:700;font-size:96px;padding:22px 52px}
#offer2{top:1180px;background:#fbf3e4;font-size:46px;padding:20px 40px}
#end{position:absolute;inset:0;background:#f2793a;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:54px;text-align:center;padding-bottom:120px}
#logo{display:flex;align-items:center;gap:26px}
#logo svg{width:150px;height:150px}
#logo svg path{fill:#fbf3e4}
#logo span{font-family:F;font-weight:700;font-size:116px;letter-spacing:-.02em}
#logo span i{font-style:normal;color:#fbf3e4}
#endline{font-family:F;font-weight:700;font-size:96px;line-height:1.05;max-width:900px}
#cta{background:#2a1b33;color:#fbf3e4;border-radius:99px;padding:32px 66px;font-weight:800;font-size:58px}
#endsub{font-size:42px;font-weight:700}
</style></head><body>
<div class="glow"></div>
<p class="legal" id="legal">Images d'illustration</p>
<div class="title hook" id="t-hook"><div id="h1">Votre animal.</div><div id="h2"><em>La star du film.</em></div></div>
<div class="title step" id="t-1"><b>1</b><span>Envoyez ses photos</span></div>
<div class="title step" id="t-2"><b>2</b><span>Choisissez son aventure</span></div>
<div class="title step" id="t-3"><b>3</b><span>Recevez son film</span></div>
<div id="card"><div id="strip">${media.map((m) => `<div class="item"><img src="${m.still ?? m.frames[0]}"></div>`).join("")}</div>
  <div id="chip"></div>
  <div id="player"><div class="play"><svg width="26" height="26" viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z" fill="#2a1b33"/></svg></div><div class="track"><div class="fill" id="fill"></div></div><span id="time">0:00</span></div>
</div>
<svg id="arrow" viewBox="0 0 220 200"><path id="arrowbg" style="stroke:#fbf3e4;stroke-width:22" d="M20 20 C 40 140, 120 170, 190 120 M160 105 L195 118 L180 152"/><path id="arrowpath" d="M20 20 C 40 140, 120 170, 190 120 M160 105 L195 118 L180 152"/></svg>
<div id="pola"><img src="${url(path.join(STILLS, "before.png"))}"><p>Votre animal</p></div>
<p class="pill" id="offer1">Aperçu offert</p>
<p class="pill" id="offer2">Vous ne payez que si vous adorez</p>
<div id="end"><div id="logo">${PAW}<span>MyPet<i>Movie</i></span></div><p id="endline">Le film de votre animal</p><p id="cta">Créer son film →</p><p id="endsub">Aperçu offert · Sans compte</p></div>
<script>
const MEDIA = ${JSON.stringify(media)};
const CW = 620;
const clamp = (x) => Math.max(0, Math.min(1, x));
const p = (t, a, b) => clamp((t - a) / (b - a));
const io = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const out = (x) => 1 - Math.pow(1 - x, 3);
const back = (x) => { const c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
const lerp = (a, b, x) => a + (b - a) * x;
const $ = (id) => document.getElementById(id);
const set = (id, css) => Object.assign($(id).style, css);

// Titres : entrée (montée + fondu) puis sortie (fondu vers le haut).
function title(id, tin, tout) {
  const a = out(p(window.T, tin, tin + 0.4)), b = io(p(window.T, tout - 0.3, tout));
  set(id, { opacity: a * (1 - b), transform: "translateY(" + (lerp(50, 0, a) - 40 * b) + "px)" });
}
// Carrousel : une position continue (0 = première aventure), chaque passage glisse en 0,4 s.
const STEPS = [5.3, 6.4, 7.5, 8.6, 9.7].map((s) => [s, s + 0.4]);
const position = (t) => STEPS.reduce((n, [a, b]) => n + io(p(t, a, b)), 0);

window.renderAt = async (t) => {
  window.T = t;
  // 1. Accroche
  const h1 = back(p(t, 0.15, 0.6)), h2 = back(p(t, 0.45, 0.9)), hOut = io(p(t, 2.3, 2.6));
  set("h1", { transform: "scale(" + lerp(0.6, 1, h1) + ")", opacity: clamp(h1 * 2) });
  set("h2", { transform: "scale(" + lerp(0.6, 1, h2) + ")", opacity: clamp(h2 * 2) });
  set("t-hook", { opacity: 1 - hOut, transform: "translateY(" + (-40 * hOut) + "px)" });
  title("t-1", 2.55, 4.75);
  title("t-2", 4.8, 10.8);
  title("t-3", 10.85, 13.6);

  // Le polaroïd « Votre animal » : arrive au centre, puis se range dans le coin pour la suite.
  const drop = out(p(t, 0.35, 1.0)), park = io(p(t, 4.0, 4.7));
  const sway = Math.sin(t * 2.2) * 1.2;
  const x = lerp(250, 36, park), y = lerp(lerp(1500, 690, drop), 560, park);
  const s = lerp(1.12, 0.5, park), r = lerp(lerp(-14, -4, drop), -7, park) + sway;
  // petit « clic » d'envoi à l'étape 1
  const bump = 1 + 0.05 * Math.sin(Math.PI * p(t, 3.1, 3.45));
  set("pola", { transform: "translate(" + x + "px," + y + "px) rotate(" + r + "deg) scale(" + (s * bump) + ")", transformOrigin: "0 0", opacity: clamp(drop * 1.5) });

  // Le cadre du film monte depuis le bas.
  const rise = out(p(t, 4.2, 4.9));
  const grow = io(p(t, 10.85, 11.4)), shrink = io(p(t, 13.6, 14.0));
  const scale = lerp(lerp(0.9, 1, rise), 1.1, grow);
  set("card", { transform: "translateY(" + lerp(1000, 0, rise) + "px) scale(" + scale + ")", opacity: rise > 0 ? 1 : 0 });
  const pos = position(t) + io(p(t, 10.85, 11.25));
  $("strip").style.transform = "translateX(" + (-pos * CW) + "px)";
  const cur = Math.round(pos), frac = Math.abs(pos - cur);
  $("chip").textContent = MEDIA[cur].title;
  set("chip", { opacity: clamp(1 - frac * 4) * (1 - grow), transform: "translateY(" + (-30 * clamp(frac * 4)) + "px)" });

  // Images : clip animé si disponible, sinon lent zoom sur l'image fixe.
  const decodes = [];
  document.querySelectorAll(".item img").forEach((img, i) => {
    const m = MEDIA[i];
    const start = i === 0 ? 4.2 : i < 6 ? STEPS[i - 1][0] : 10.85;
    const local = Math.max(0, t - start);
    if (m.frames.length) {
      const src = m.frames[Math.min(m.frames.length - 1, Math.floor(local * 30))];
      if (img.getAttribute("src") !== src) { img.setAttribute("src", src); decodes.push(img.decode().catch(() => {})); }
    } else {
      img.style.transform = "scale(" + (1.02 + 0.035 * local) + ")";
    }
  });

  // Lecteur : la barre avance pendant le plan « Recevez son film ».
  const play = p(t, 11.3, 13.6);
  set("player", { opacity: grow });
  $("fill").style.width = (play * 100) + "%";
  $("time").textContent = "0:" + String(Math.round(play * 20)).padStart(2, "0");

  // La flèche de la photo vers le film.
  const draw = io(p(t, 4.75, 5.3));
  const path = $("arrowpath"), len = 420;
  set("arrowpath", { strokeDasharray: len, strokeDashoffset: len * (1 - draw) });
  set("arrowbg", { strokeDasharray: len, strokeDashoffset: len * (1 - draw) });
  set("arrow", { opacity: draw > 0 ? 1 : 0 });

  // Aperçu offert
  const o1 = back(p(t, 13.75, 14.15)), o2 = back(p(t, 13.95, 14.35));
  set("offer1", { transform: "translateX(-50%) scale(" + o1 + ") rotate(-3deg)", opacity: clamp(o1 * 2) });
  set("offer2", { transform: "translateX(-50%) scale(" + o2 + ") rotate(2deg)", opacity: clamp(o2 * 2) });

  // Fin : un cercle abricot recouvre tout, puis logo et bouton arrivent.
  const wipe = io(p(t, 15.2, 15.75));
  set("end", { clipPath: "circle(" + (wipe * 120) + "% at 50% 62%)" });
  [["logo", 15.55], ["endline", 15.75], ["cta", 15.95], ["endsub", 16.15]].forEach(([id, a]) => {
    const k = back(p(t, a, a + 0.4));
    set(id, { transform: "translateY(" + lerp(60, 0, clamp(k)) + "px) scale(" + lerp(0.85, 1, k) + ")", opacity: clamp(k * 2) });
  });
  set("legal", { opacity: 0.75 * (1 - wipe) });
  void shrink;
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

// Bande-son : music.mp3 (musique libre de droits, voir MUSIC-LICENSE.md) + bruitages synthétisés par audio.mjs ;
// sans music.mp3, la bande-son originale complète d'audio.mjs (musique + bruitages).
const SOUNDTRACK = path.join(TMP, "soundtrack.wav");
const r = spawnSync(process.execPath, [path.join(HERE, "audio.mjs"), SOUNDTRACK, String(TOTAL)], {
  stdio: "inherit",
  env: existsSync(MUSIC) ? { ...process.env, STEM: "sfx" } : process.env,
});
if (r.status !== 0) throw new Error("audio.mjs a échoué");
const audio = existsSync(MUSIC)
  ? ["-i", MUSIC, "-i", SOUNDTRACK, "-filter_complex",
    `[1:a]atrim=0:${TOTAL},loudnorm=I=-16:TP=-2,afade=out:st=${TOTAL - 1.2}:d=1.2[m];` +
    `[2:a]volume=1.6[s];[m][s]amix=inputs=2:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,alimiter=limit=0.84:level=false[a]`, "-map", "0:v", "-map", "[a]"]
  : ["-i", SOUNDTRACK, "-af", "loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,alimiter=limit=0.84:level=false", "-map", "0:v", "-map", "1:a"];
const main = path.join(OUT, "mypetmovie-facebook-9x16.mp4");
ff(["-framerate", String(FPS), "-i", path.join(TMP, "frames", "%04d.jpg"), ...audio, "-t", String(TOTAL),
  "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-preset", "slow", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", main]);
ff(["-i", main, "-vf", `crop=${W}:1350:0:${(H - 1350) / 2}`, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-preset", "slow",
  "-c:a", "copy", "-movflags", "+faststart", path.join(OUT, "mypetmovie-facebook-4x5.mp4")]);
rmSync(TMP, { recursive: true, force: true });
const animated = media.filter((m) => m.frames.length).map((m) => m.slug);
console.log(`OK ${TOTAL} s — clips animés : ${animated.join(", ") || "aucun (images fixes)"}`);

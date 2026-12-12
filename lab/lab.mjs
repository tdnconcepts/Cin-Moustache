#!/usr/bin/env node
/**
 * Laboratoire de production MyPetMovie — outil en ligne de commande (interne, indépendant du site).
 *
 *   node lab/lab.mjs <commande> [options]
 *
 * Commandes :
 *   new       --recipe ski --shot s1 --step image|video|motion --model <id> [--method A|B|C] [--ref chat-roux-01]
 *             [--input R0003|chemin] [--platform magnific-ui|api|local] [--params '{"resolution":"720p","seconds":5}']
 *             [--prompt "…"] [--credits 0] [--note "…"]
 *             → crée un essai (lab/runs/R000N/run.json) avec le prompt composé depuis la recette et le coût théorique API.
 *   attach    <runId> <fichier|url> [--waited 180] [--note "…"]  → joint le résultat (copie ou téléchargement), mesure, clôt l'essai.
 *   fail      <runId> --reason "…"                              → essai raté (compte dans les régénérations).
 *   score     <runId> --fidelity 1-5 --motion 1-5 --realism 1-5 [--defects "a; b"] [--by owner|claude] [--note "…"]
 *   list      [--recipe ski]
 *   compare   <runId> <runId> […] [--out nom]                   → planche ou vidéo côte à côte (lab/compare/).
 *   assemble  --recipe ski --shots R0004,R0005,R0006 [--ref chat-roux-01] [--name Caramel]
 *             → film de 20 s (intro, 3 plans, fin, musique, bruitages), marqué « Labo » (lab/films/).
 *   cost      [--conversion 0.15] [--target 2.5]                → coût par commande finalisée, par combinaison de modèles.
 *   report                                                      → lab/report.html (tous les essais, médias, notes, coûts).
 *
 * Aucune commande n'appelle de service payant : les générations se font à la main (Magnific gratuit) ou,
 * plus tard, par une API explicitement approuvée par le propriétaire.
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const LAB = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(LAB, "..");
const RUNS = path.join(LAB, "runs");
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const writeJson = (p, v) => writeFileSync(p, JSON.stringify(v, null, 2) + "\n");
const now = () => new Date().toISOString();
const MODELS = () => readJson(path.join(LAB, "config/models.json")).models;
const COST = () => readJson(path.join(LAB, "config/cost-model.json"));

// ───────── arguments ─────────
const [cmd, ...rest] = process.argv.slice(2);
const pos = [], opt = {};
for (let i = 0; i < rest.length; i++) {
  if (rest[i].startsWith("--")) {
    const k = rest[i].slice(2);
    opt[k] = rest[i + 1] && !rest[i + 1].startsWith("--") ? rest[++i] : true;
  } else pos.push(rest[i]);
}
const die = (msg) => { console.error("✗ " + msg); process.exit(1); };
const need = (k) => opt[k] ?? die(`option --${k} requise`);

// ───────── données ─────────
const recipe = (id) => {
  const p = path.join(LAB, "recipes", `${id}.json`);
  return existsSync(p) ? readJson(p) : die(`recette inconnue : ${id}`);
};
const reference = (id) => {
  const dir = path.join(LAB, "references/animals", id);
  return existsSync(dir) ? { ...readJson(path.join(dir, "meta.json")), dir } : die(`référence inconnue : ${id}`);
};
const model = (id) => MODELS().find((m) => m.id === id) ?? die(`modèle inconnu : ${id} (voir lab/config/models.json)`);
const runDir = (id) => path.join(RUNS, id);
const loadRun = (id) => existsSync(path.join(runDir(id), "run.json")) ? readJson(path.join(runDir(id), "run.json")) : die(`essai inconnu : ${id}`);
const saveRun = (r) => writeJson(path.join(runDir(r.id), "run.json"), r);
const allRuns = () => existsSync(RUNS) ? readdirSync(RUNS).filter((d) => existsSync(path.join(RUNS, d, "run.json"))).sort().map(loadRun) : [];
const nextId = () => "R" + String(allRuns().length + 1).padStart(4, "0");

const fill = (text, ref, rec) => text
  .replaceAll("{species}", ref.species === "dog" ? "dog" : ref.species === "cat" ? "cat" : "pet")
  .replaceAll("{animal}", ref.description).replaceAll("{name}", ref.name).replaceAll("{title}", rec?.title ?? "");

function composePrompt(step, rec, shot, ref) {
  if (step === "image") return fill(`${shot.image} ${rec.identity} Wardrobe: ${rec.wardrobe}. ${rec.style}.`, ref, rec);
  if (step === "motion") return fill(`${shot.motion} ${rec.identity} Wardrobe: ${rec.wardrobe}.`, ref, rec);
  return fill(`${shot.motion} ${rec.style}.`, ref, rec);
}

// Coût théorique via API (USD et EUR) : au réglage testé et au réglage de production (1080p si disponible).
function theoreticalCost(m, step, params) {
  const eur = COST().eurPerUsd;
  if (m.api.usdPerImage != null) {
    const usd = m.api.usdPerImage * (params.count ?? 1);
    return { usd, eur: +(usd * eur).toFixed(4), basis: `${params.count ?? 1} image × ${m.api.usdPerImage} $`, sources: m.priceSources };
  }
  const prices = m.api.usdPerSecond ?? {};
  const secs = Number(params.seconds ?? 5);
  const tested = params.resolution && prices[params.resolution] != null ? params.resolution : Object.keys(prices)[0];
  const prod = prices["1080p"] != null ? "1080p" : Object.keys(prices).at(-1);
  const usd = secs * prices[tested], usdProd = secs * prices[prod];
  return {
    usd: +usd.toFixed(4), eur: +(usd * eur).toFixed(4), basis: `${secs} s × ${prices[tested]} $/s (${tested})`,
    production: { resolution: prod, usd: +usdProd.toFixed(4), eur: +(usdProd * eur).toFixed(4) }, sources: m.priceSources, step,
  };
}

function probe(file) {
  const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height:format=duration", "-of", "json", file], { encoding: "utf8" });
  try {
    const j = JSON.parse(r.stdout);
    const s = j.streams?.find((x) => x.width) ?? {};
    return { width: s.width ?? null, height: s.height ?? null, duration: j.format?.duration ? +(+j.format.duration).toFixed(2) : null };
  } catch { return {}; }
}
function ff(args, cwd) {
  const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", ...args], { stdio: "inherit", cwd });
  if (r.status !== 0) die("ffmpeg a échoué : " + args.join(" "));
}
const outputFile = (run) => run.outputs?.[0] ? path.join(runDir(run.id), run.outputs[0].file) : null;
const isVideo = (f) => /\.(mp4|mov|webm)$/i.test(f ?? "");

// ───────── commandes ─────────
const commands = {
  new() {
    const rec = recipe(need("recipe")), ref = reference(opt.ref ?? "chat-roux-01");
    const shot = rec.shots.find((s) => s.id === need("shot")) ?? die(`plan inconnu : ${opt.shot}`);
    const step = need("step"), m = model(need("model"));
    const params = { seconds: shot.seconds, ...(opt.params ? JSON.parse(opt.params) : {}) };
    const id = nextId();
    mkdirSync(runDir(id), { recursive: true });
    const inputs = [];
    if (opt.input) inputs.push(/^R\d{4}$/.test(opt.input) ? { type: "run", id: opt.input } : { type: "file", path: opt.input });
    if (step === "image" || step === "motion") inputs.push({ type: "reference", id: ref.id, photos: ref.photos });
    if (step === "motion" && shot.motionReference) inputs.push({ type: "motion-reference", path: shot.motionReference });
    const run = {
      id, createdAt: now(), status: "submitted",
      recipe: rec.id, shot: shot.id, shotName: shot.name, method: opt.method ?? (step === "motion" ? "B" : "A"), step,
      model: m.id, modelLabel: m.label, platform: opt.platform ?? "magnific-ui", reference: ref.id, inputs,
      prompt: opt.prompt ?? composePrompt(step, rec, shot, ref), negative: fill(rec.negative, ref, rec), params,
      credits: { shown: opt.credits != null ? Number(opt.credits) : null, note: opt.credits === "0" ? "« Credit-free » affiché" : null },
      timing: { submittedAt: now(), finishedAt: null, elapsedSeconds: null, waitedSeconds: null },
      theoreticalCost: theoreticalCost(m, step, params),
      outputs: [], evaluations: [], notes: opt.note ? [opt.note] : [],
    };
    saveRun(run);
    console.log(`✓ ${id} créé — ${rec.id}/${shot.id} ${step} avec ${m.label}`);
    console.log(`  coût API théorique : ${run.theoreticalCost.basis} = ${run.theoreticalCost.eur} €` +
      (run.theoreticalCost.production ? ` (production ${run.theoreticalCost.production.resolution} : ${run.theoreticalCost.production.eur} €)` : ""));
    console.log("\n--- prompt ---\n" + run.prompt + "\n--- négatif ---\n" + run.negative);
  },

  attach() {
    const run = loadRun(pos[0] ?? die("runId requis")), src = pos[1] ?? die("fichier ou url requis");
    const ext = (src.split("?")[0].match(/\.(png|jpe?g|webp|mp4|mov|webm)$/i)?.[0] ?? (opt.kind === "image" ? ".png" : ".mp4")).toLowerCase();
    const file = `output-${run.outputs.length + 1}${ext}`, dest = path.join(runDir(run.id), file);
    if (/^https?:\/\//.test(src)) {
      const r = spawnSync("curl", ["-sSL", "-o", dest, src], { stdio: "inherit" });
      if (r.status !== 0) die("téléchargement impossible");
    } else copyFileSync(path.resolve(src), dest);
    run.outputs.push({ file, kind: isVideo(file) ? "video" : "image", ...probe(dest), source: /^https?:/.test(src) ? "url" : path.relative(ROOT, path.resolve(src)) });
    run.status = "done";
    run.timing.finishedAt = now();
    run.timing.elapsedSeconds = Math.round((Date.parse(run.timing.finishedAt) - Date.parse(run.timing.submittedAt)) / 1000);
    if (opt.waited) run.timing.waitedSeconds = Number(opt.waited);
    if (opt.note) run.notes.push(opt.note);
    saveRun(run);
    console.log(`✓ ${run.id} : ${file} (${run.outputs.at(-1).width}x${run.outputs.at(-1).height}${run.outputs.at(-1).duration ? ", " + run.outputs.at(-1).duration + " s" : ""}), ${run.timing.elapsedSeconds} s depuis la création`);
  },

  fail() {
    const run = loadRun(pos[0] ?? die("runId requis"));
    Object.assign(run, { status: "failed" });
    run.timing.finishedAt = now();
    run.notes.push("Échec : " + need("reason"));
    saveRun(run);
    console.log(`✓ ${run.id} marqué en échec`);
  },

  score() {
    const run = loadRun(pos[0] ?? die("runId requis"));
    const n = (k) => { const v = Number(need(k)); return v >= 1 && v <= 5 ? v : die(`--${k} doit valoir 1 à 5`); };
    run.evaluations.push({
      by: opt.by ?? "owner", at: now(), fidelity: n("fidelity"), motion: run.step === "image" || (opt.motion == null && opt.by === "claude") ? null : n("motion"), realism: n("realism"),
      defects: opt.defects ? String(opt.defects).split(";").map((s) => s.trim()).filter(Boolean) : [], note: opt.note ?? null,
      preliminary: (opt.by ?? "owner") === "claude",
    });
    saveRun(run);
    console.log(`✓ note ajoutée à ${run.id}`);
  },

  list() {
    const rows = allRuns().filter((r) => !opt.recipe || r.recipe === opt.recipe);
    for (const r of rows) {
      const e = r.evaluations.at(-1);
      console.log([r.id, r.status.padEnd(9), `${r.recipe}/${r.shot}`.padEnd(16), r.method, r.step.padEnd(6), r.model.padEnd(24),
        `${r.theoreticalCost.eur} €`.padEnd(9), e ? `F${e.fidelity} M${e.motion ?? "-"} R${e.realism}` : "non noté"].join("  "));
    }
    if (!rows.length) console.log("Aucun essai.");
  },

  compare() {
    const runs = pos.map(loadRun).filter((r) => outputFile(r));
    if (runs.length < 2) die("au moins deux essais terminés");
    const dir = path.join(LAB, "compare");
    mkdirSync(dir, { recursive: true });
    const tmp = path.join(dir, ".tmp");
    rmSync(tmp, { recursive: true, force: true });
    mkdirSync(tmp);
    copyFileSync("C:/Windows/Fonts/arialbd.ttf", path.join(tmp, "font.ttf"));
    const video = runs.every((r) => isVideo(outputFile(r)));
    const args = [], parts = [];
    runs.forEach((r, i) => {
      writeFileSync(path.join(tmp, `l${i}.txt`), `${r.id} · ${r.modelLabel}`);
      args.push(...(video ? [] : ["-loop", "1", "-t", "1"]), "-i", outputFile(r));
      parts.push(`[${i}:v]scale=432:768:force_original_aspect_ratio=increase,crop=432:768,setsar=1,fps=30,` +
        `drawtext=fontfile=font.ttf:textfile=l${i}.txt:fontsize=20:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=8:x=10:y=10[v${i}]`);
    });
    const name = opt.out ?? runs.map((r) => r.id).join("-vs-");
    const out = path.join(dir, `${name}.${video ? "mp4" : "jpg"}`);
    const graph = parts.join(";") + ";" + runs.map((_, i) => `[v${i}]`).join("") + `hstack=inputs=${runs.length}[o]`;
    ff([...args, "-filter_complex", graph, "-map", "[o]", ...(video ? ["-shortest", "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p"] : ["-frames:v", "1", "-q:v", "3"]), out], tmp);
    rmSync(tmp, { recursive: true, force: true });
    console.log(`✓ ${path.relative(ROOT, out)}`);
  },

  assemble() {
    const rec = recipe(need("recipe")), base = reference(opt.ref ?? "chat-roux-01"), ref = { ...base, name: opt.name ?? base.name };
    const ids = String(need("shots")).split(",");
    const shotRuns = ids.map(loadRun);
    const W = 1080, H = 1920, FPS = 30;
    const out = path.join(LAB, "films"), tmp = path.join(out, ".tmp");
    rmSync(tmp, { recursive: true, force: true });
    mkdirSync(tmp, { recursive: true });
    copyFileSync("C:/Windows/Fonts/georgiab.ttf", path.join(tmp, "title.ttf"));
    copyFileSync("C:/Windows/Fonts/arialbd.ttf", path.join(tmp, "sans.ttf"));
    writeFileSync(path.join(tmp, "lab.txt"), "LABO · TEST INTERNE · PAS UN FILM CLIENT");
    const segs = [], cues = [];
    let t = 0, k = 0;
    for (const part of rec.structure) {
      const seg = path.join(tmp, `seg${k}.mp4`);
      if (part.type === "intro") {
        writeFileSync(path.join(tmp, `t${k}.txt`), fill(part.text, ref, rec));
        writeFileSync(path.join(tmp, `s${k}.txt`), "Votre animal");
        ff(["-loop", "1", "-i", path.join(ref.dir, ref.photos[0]), "-t", String(part.seconds), "-vf",
          `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},zoompan=z='1+0.0008*on':d=${part.seconds * FPS}:s=${W}x${H}:fps=${FPS},` +
          `drawtext=fontfile=sans.ttf:textfile=s${k}.txt:fontsize=44:fontcolor=white:x=(w-tw)/2:y=330:shadowcolor=black@0.6:shadowx=2:shadowy=2,` +
          `drawtext=fontfile=title.ttf:textfile=t${k}.txt:fontsize=110:fontcolor=white:x=(w-tw)/2:y=400:shadowcolor=black@0.6:shadowx=3:shadowy=3,` +
          `drawtext=fontfile=sans.ttf:textfile=lab.txt:fontsize=26:fontcolor=white@0.8:x=(w-tw)/2:y=h-120`,
          "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", String(FPS), seg], tmp);
        cues.push({ t: t + 0.05, type: "shutter" });
      } else if (part.type === "shot") {
        const shot = rec.shots.find((s) => s.id === part.id);
        const r = shotRuns.find((x) => x.shot === part.id) ?? (opt.placeholder ? shotRuns[0] : die(`aucun essai fourni pour le plan ${part.id} (--placeholder pour réutiliser le premier, maquette)`));
        const src = outputFile(r);
        if (!isVideo(src)) die(`${r.id} n'est pas une vidéo`);
        ff(["-i", src, "-t", String(shot.seconds), "-vf", `fps=${FPS},scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,` +
          `drawtext=fontfile=sans.ttf:textfile=lab.txt:fontsize=26:fontcolor=white@0.8:x=(w-tw)/2:y=h-120`, "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", seg], tmp);
        part.seconds = shot.seconds;
      } else if (part.type === "outro") {
        writeFileSync(path.join(tmp, `t${k}.txt`), fill(part.text, ref, rec));
        writeFileSync(path.join(tmp, `b${k}.txt`), "MyPetMovie");
        ff(["-f", "lavfi", "-i", `color=c=0xF2793A:s=${W}x${H}:d=${part.seconds}:r=${FPS}`, "-vf",
          `drawtext=fontfile=title.ttf:textfile=b${k}.txt:fontsize=120:fontcolor=0x2A1B33:x=(w-tw)/2:y=760,` +
          `drawtext=fontfile=title.ttf:textfile=t${k}.txt:fontsize=64:fontcolor=0xFBF3E4:x=(w-tw)/2:y=940,` +
          `drawtext=fontfile=sans.ttf:textfile=lab.txt:fontsize=26:fontcolor=0x2A1B33:x=(w-tw)/2:y=h-120`,
          "-c:v", "libx264", "-pix_fmt", "yuv420p", seg], tmp);
      }
      for (const c of rec.audio?.sfx ?? []) {
        if (c.at === (part.type === "shot" ? `shot:${part.id}` : part.type)) cues.push({ t: t + c.offset, type: c.type });
      }
      segs.push(seg);
      t += part.seconds;
      k++;
    }
    writeFileSync(path.join(tmp, "list.txt"), segs.map((s) => `file '${path.basename(s)}'`).join("\n"));
    const silent = path.join(tmp, "video.mp4");
    ff(["-f", "concat", "-safe", "0", "-i", "list.txt", "-c", "copy", silent], tmp);
    // Son : musique de la recette + bruitages (marketing/facebook/audio.mjs, SCENE=cues)
    const sfx = path.join(tmp, "sfx.wav");
    const a = spawnSync(process.execPath, [path.join(ROOT, "marketing/facebook/audio.mjs"), sfx, String(t)], {
      stdio: "inherit", env: { ...process.env, STEM: "sfx", SCENE: "cues", CUES: JSON.stringify(cues) },
    });
    if (a.status !== 0) die("audio.mjs a échoué");
    mkdirSync(out, { recursive: true });
    const film = path.join(out, `${rec.id}-${ids.join("-")}.mp4`);
    const music = rec.audio?.music ? path.join(ROOT, rec.audio.music) : null;
    if (music && existsSync(music)) {
      ff(["-i", silent, "-ss", String(rec.audio.musicStart ?? 0), "-i", music, "-i", sfx, "-filter_complex",
        `[1:a]atrim=0:${t},asetpts=PTS-STARTPTS,loudnorm=I=-16:TP=-2,afade=in:d=0.05,afade=out:st=${t - 1.5}:d=1.5[m];[2:a]volume=1.6[s];` +
        `[m][s]amix=inputs=2:normalize=0,loudnorm=I=-14:TP=-1.5,aresample=48000,alimiter=limit=0.8:level=false[a]`,
        "-map", "0:v", "-map", "[a]", "-t", String(t), "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", film]);
    } else {
      ff(["-i", silent, "-i", sfx, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-movflags", "+faststart", film]);
    }
    rmSync(tmp, { recursive: true, force: true });
    console.log(`✓ ${path.relative(ROOT, film)} (${t} s)`);
  },

  cost() {
    const c = COST(), models = MODELS(), eur = c.eurPerUsd;
    const conv = Number(opt.conversion ?? c.preview.conversionRate), target = Number(opt.target ?? c.targetEurPerOrder);
    const { aiShots, secondsPerShot } = c.film;
    const images = models.filter((m) => m.api.usdPerImage != null);
    const fixed = Object.entries(c.fixedUsdPerOrder).filter(([k]) => !k.startsWith("_")).reduce((s, [, v]) => s + v, 0);
    const rows = [];
    for (const v of models.filter((m) => m.api.usdPerSecond)) {
      for (const [res, perSec] of Object.entries(v.api.usdPerSecond)) {
        for (const img of images) {
          const preview = (c.preview.images * c.preview.attempts * img.api.usdPerImage) / conv;
          const motion = v.methods.includes("B") && !v.methods.includes("A");
          // Méthode B : une image costumée par film (pas une par plan) ; méthodes A/C : une image par plan.
          const shotImages = (motion ? 1 : aiShots) * c.attempts.shotImage * img.api.usdPerImage;
          const video = aiShots * secondsPerShot * c.attempts.shotVideo * perSec;
          const usd = preview + shotImages + video + fixed;
          rows.push({ video: `${v.id} ${res}`, image: img.id, method: motion ? "B" : "A/C", local: v.platform === "local" || v.id.endsWith("-local"), eur: usd * eur, preview: preview * eur, images: shotImages * eur, vid: video * eur });
        }
      }
    }
    rows.sort((a, b) => a.eur - b.eur);
    console.log(`Coût par commande finalisée — ${aiShots} plans IA × ${secondsPerShot} s, essais ${c.attempts.shotImage} (image) / ${c.attempts.shotVideo} (vidéo), conversion aperçu → commande ${Math.round(conv * 100)} %, 1 $ = ${eur} €\n`);
    console.log("total €  ok  méthode  vidéo                          image               aperçu  images  vidéo");
    for (const r of rows) {
      console.log(`${r.eur.toFixed(2).padStart(6)}  ${r.local ? "R " : r.eur <= target ? "✓ " : "✗ "}  ${r.method.padEnd(7)}  ${r.video.padEnd(30)} ${r.image.padEnd(18)} ${r.preview.toFixed(2).padStart(6)}  ${r.images.toFixed(2).padStart(6)}  ${r.vid.toFixed(2).padStart(5)}`);
    }
    console.log(`\nR = génération locale, recherche seulement (pas une option de production). Cible : ${target} €.`);
    console.log(`Le résultat dépend fortement de --conversion (part des aperçus gratuits qui deviennent des commandes). Les prix sont ceux des API au ${readJson(path.join(LAB, "config/models.json")).checkedAt} (voir lab/config/models.json).`);
  },

  report() {
    const runs = allRuns(), esc = (s) => String(s ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
    const recipes = readdirSync(path.join(LAB, "recipes")).map((f) => readJson(path.join(LAB, "recipes", f)));
    const card = (r) => {
      const f = r.outputs[0] ? `runs/${r.id}/${r.outputs[0].file}` : null;
      const media = !f ? `<div class="empty">${r.status === "failed" ? "échec" : "en attente"}</div>` : isVideo(f) ? `<video src="${f}" controls muted loop playsinline></video>` : `<img src="${f}">`;
      const ev = r.evaluations.map((e) => `<li>${e.by}${e.preliminary ? " (préliminaire)" : ""} : fidélité ${e.fidelity}/5${e.motion ? `, mouvement ${e.motion}/5` : ""}, réalisme ${e.realism}/5${e.defects.length ? ` — défauts : ${esc(e.defects.join(", "))}` : ""}${e.note ? ` — ${esc(e.note)}` : ""}</li>`).join("");
      return `<article><div class="m">${media}</div><h3>${r.id} · ${esc(r.modelLabel)}</h3>
<p class="meta">Méthode ${r.method} · étape ${r.step} · ${esc(r.platform)} · ${esc(JSON.stringify(r.params))}<br>
Temps : ${r.timing.elapsedSeconds ?? "?"} s${r.timing.waitedSeconds ? ` (attente ${r.timing.waitedSeconds} s)` : ""} · crédits : ${r.credits.shown ?? "?"} · coût API théorique : ${r.theoreticalCost.eur} €${r.theoreticalCost.production ? ` (prod. ${r.theoreticalCost.production.resolution} ${r.theoreticalCost.production.eur} €)` : ""}</p>
<details><summary>Prompt</summary><p>${esc(r.prompt)}</p><p><i>Négatif :</i> ${esc(r.negative)}</p></details>
<ul>${ev || "<li>non noté</li>"}</ul>${r.notes.length ? `<p class="meta">${esc(r.notes.join(" · "))}</p>` : ""}</article>`;
    };
    const sections = recipes.map((rec) => `<h2>${esc(rec.title)} <small>(${rec.id})</small></h2>` + rec.shots.map((s) => {
      const rs = runs.filter((r) => r.recipe === rec.id && r.shot === s.id);
      return `<h4>${s.id} — ${esc(s.name)}</h4><div class="grid">${rs.map(card).join("") || "<p>Aucun essai.</p>"}</div>`;
    }).join("")).join("");
    const films = existsSync(path.join(LAB, "films")) ? readdirSync(path.join(LAB, "films")).filter((f) => f.endsWith(".mp4")) : [];
    const compares = existsSync(path.join(LAB, "compare")) ? readdirSync(path.join(LAB, "compare")).filter((f) => /\.(mp4|jpg)$/.test(f)) : [];
    const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Labo MyPetMovie</title><style>
body{font-family:system-ui,sans-serif;background:#fbf3e4;color:#2a1b33;margin:0;padding:24px 32px}h1{margin:0 0 4px}h2{margin-top:40px;border-bottom:2px solid #f2793a}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:16px}article{background:#fff;border-radius:12px;padding:12px;box-shadow:0 2px 8px rgb(0 0 0/.08)}
.m img,.m video{width:100%;aspect-ratio:9/16;object-fit:cover;border-radius:8px;background:#2a1b33}.empty{aspect-ratio:9/16;display:grid;place-items:center;background:#eee;border-radius:8px}
h3{font-size:15px;margin:8px 0 4px}.meta{font-size:12px;color:#5d4b68}ul{font-size:13px;padding-left:18px}details{font-size:12px}.wide video,.wide img{max-width:100%;max-height:70vh}</style></head><body>
<h1>Laboratoire de production</h1><p class="meta">Généré le ${new Date().toLocaleString("fr-FR")} · ${runs.length} essais · interne, ne pas diffuser</p>
${films.length ? `<h2>Films assemblés</h2><div class="grid">${films.map((f) => `<article><div class="m"><video src="films/${f}" controls playsinline></video></div><h3>${f}</h3></article>`).join("")}</div>` : ""}
${compares.length ? `<h2>Comparaisons</h2>${compares.map((f) => `<div class="wide"><h4>${f}</h4>${f.endsWith(".mp4") ? `<video src="compare/${f}" controls muted loop></video>` : `<img src="compare/${f}">`}</div>`).join("")}` : ""}
${sections}</body></html>`;
    writeFileSync(path.join(LAB, "report.html"), html);
    console.log(`✓ lab/report.html (${runs.length} essais)`);
  },
};

(commands[cmd] ?? (() => { console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("*/")[0]); }))();

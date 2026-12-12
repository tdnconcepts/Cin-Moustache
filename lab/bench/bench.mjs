#!/usr/bin/env node
/**
 * Benchmark vidéo R&D (fal.ai / Kie.ai) — trois cas d'usage séparés : A (photo → aventure), B (édition de la vidéo
 * personnelle : garder tout, changer l'action), C (personnalisation d'un template).
 *
 *   node lab/bench/bench.mjs list [--family A|B|C] [--tier 1]
 *   node lab/bench/bench.mjs plan                       → budget par palier (USD et EUR)
 *   node lab/bench/bench.mjs prepare                    → prépare les entrées EN LOCAL (gratuit, rien n'est envoyé)
 *   node lab/bench/bench.mjs dry-run <id>               → affiche la requête exacte, sans rien envoyer
 *   node lab/bench/bench.mjs run <id> --execute         → DÉPENSE : exige RD_ALLOW_SPEND=true, une clé, et le budget
 *   node lab/bench/bench.mjs ssim <id> [--take 1]       → conservation du décor : SSIM/PSNR entre la source et le résultat
 *   node lab/bench/bench.mjs use-still <id> <NOM>       → une image générée (ex. A-P1-ski) devient l'entrée STILL_SKI…
 *   node lab/bench/bench.mjs report                     → lab/bench/report.html : tout regarder et comparer (lecture synchronisée)
 *
 * Verrous de dépense (tous obligatoires pour « run ») : option --execute, RD_ALLOW_SPEND=true dans .env.local,
 * RD_BUDGET_USD (plafond cumulé), registre lab/bench/ledger.json (chaque appel y est inscrit AVANT l'envoi).
 * Les clés (FAL_KEY, KIE_API_KEY) sont lues dans .env.local et ne sont jamais affichées ni enregistrées.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FAMILY_LABEL, TESTS, TIER3_RESERVE_USD } from "./matrix.mjs";
import { PROVIDERS } from "./providers.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const IN = path.join(HERE, "inputs");
const OUT = path.join(HERE, "results");
const LEDGER = path.join(HERE, "ledger.json");
const EUR_PER_USD = 0.926; // 1 EUR ≈ 1,08 USD début décembre 2026

// .env.local : lu sans jamais afficher les valeurs.
for (const f of [".env.local", ".env.rd.local"]) {
  const p = path.join(ROOT, f);
  if (!existsSync(p)) continue;
  for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const [cmd, ...rest] = process.argv.slice(2);
const opt = {}, pos = [];
for (let i = 0; i < rest.length; i++) {
  if (rest[i].startsWith("--")) opt[rest[i].slice(2)] = rest[i + 1] && !rest[i + 1].startsWith("--") ? rest[++i] : true;
  else pos.push(rest[i]);
}
const die = (m) => { console.error("✗ " + m); process.exit(1); };
const usd = (n) => `$${n.toFixed(2)}`;
const eur = (n) => `${(n * EUR_PER_USD).toFixed(2)} €`;
const find = (id) => TESTS.find((t) => t.id === id) ?? die(`test inconnu : ${id}`);

// ───────── entrées préparées (noms logiques → fichiers) ─────────
const FILES = {
  REF_FACE: "ref-face.jpg", REF_BODY: "ref-body.jpg", REF_FACE_CROP: "ref-face-crop.jpg", REF_BODY_CROP: "ref-body-crop.jpg", DEMO_CAT: "demo-cat.jpg",
  VID_5S_480: "vid-5s-480.mp4", VID_FIRST_FRAME_480: "vid-first-frame-480.jpg",
  VID_5S_720: "vid-5s-720.mp4", VID_10S_720: "vid-10s-720.mp4", VID_FIRST_FRAME: "vid-first-frame.jpg",
  TPL_SKI: "tpl-ski-720.mp4", TPL_SKI_FIRST_FRAME: "tpl-ski-first-frame.jpg",
  STILL_SKI: "still-ski.jpg", STILL_SKI_LANDED: "still-ski-landed.jpg", STILL_SURF: "still-surf.jpg", STILL_DANSE: "still-danse.jpg",
};
const inputPath = (name) => path.join(IN, FILES[name] ?? die(`entrée inconnue : ${name}`));

function ff(args) {
  const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", ...args], { stdio: "inherit" });
  if (r.status !== 0) die("ffmpeg a échoué : " + args.join(" "));
}

const commands = {
  list() {
    for (const t of TESTS.filter((x) => (!opt.family || x.family === opt.family) && (!opt.tier || x.tier === Number(opt.tier)))) {
      console.log(`${t.id.padEnd(16)} ${t.family}  P${t.tier}  ${usd(t.costUsd).padStart(6)}  ${t.provider.padEnd(4)}  ${t.approach} — ${t.goal}`);
    }
  },

  plan() {
    let total = 0;
    for (const fam of ["A", "B", "C"]) {
      console.log(`\n══ ${FAMILY_LABEL[fam]} ══`);
      for (const tier of [1, 2]) {
        const ts = TESTS.filter((t) => t.family === fam && t.tier === tier);
        const sum = ts.reduce((s, t) => s + t.costUsd, 0);
        total += sum;
        console.log(`  Palier ${tier} : ${ts.length} test(s), ${usd(sum)} ≈ ${eur(sum)}`);
        for (const t of ts) console.log(`    ${t.id.padEnd(20)} ${usd(t.costUsd).padStart(6)}  ${t.endpoint}${t.premium ? "  ★ référence haut de gamme" : ""}`);
      }
    }
    const t1 = TESTS.filter((t) => t.tier === 1).reduce((s, t) => s + t.costUsd, 0);
    console.log(`\nPalier 1 (dépistage) : ${usd(t1)} ≈ ${eur(t1)}`);
    console.log(`Paliers 1 + 2         : ${usd(total)} ≈ ${eur(total)}`);
    console.log(`Réserve palier 3 (finalistes ×3 prises + contrôle 1080p) : ${usd(TIER3_RESERVE_USD)}`);
    console.log(`Plafond proposé       : ${usd(total + TIER3_RESERVE_USD)} ≈ ${eur(total + TIER3_RESERVE_USD)}`);
    console.log(`\nDéjà engagé (registre) : ${usd(ledger().reduce((s, e) => s + e.costUsd, 0))}`);
  },

  /** Préparation locale et gratuite des entrées (rien ne quitte l'ordinateur). */
  prepare() {
    mkdirSync(IN, { recursive: true });
    const src = path.join(ROOT, "assets/input");
    // Photos de référence : orientation corrigée, 1536 px de haut, JPEG (métadonnées retirées).
    ff(["-i", path.join(src, "img/IMG_7063.jpg"), "-vf", "scale=-2:1536", "-map_metadata", "-1", "-q:v", "2", inputPath("REF_FACE")]);
    ff(["-i", path.join(src, "img/IMG_7067.jpg"), "-vf", "scale=-2:1536", "-map_metadata", "-1", "-q:v", "2", inputPath("REF_BODY")]);
    // Vidéo du client : 480×854 d'origine → agrandie en 720×1280 (minimum de Kling O1/O3), extraits 5 s et 10 s, 30 i/s, sans son.
    const v = path.join(src, "video/IMG_7070.mov");
    // Version d'origine 480p (découpe seulement, qualité quasi sans perte) : utilisée en priorité.
    ff(["-ss", "1.5", "-i", v, "-t", "5", "-an", "-map_metadata", "-1", "-c:v", "libx264", "-crf", "12", "-pix_fmt", "yuv420p", inputPath("VID_5S_480")]);
    ff(["-i", inputPath("VID_5S_480"), "-frames:v", "1", "-q:v", "2", inputPath("VID_FIRST_FRAME_480")]);
    // Version 720p : uniquement pour les modèles qui exigent au moins 720 px (Kling O1/O3 sur fal).
    const scale = "scale=720:1280:flags=lanczos,fps=30";
    ff(["-ss", "1.5", "-i", v, "-t", "5", "-vf", scale, "-an", "-map_metadata", "-1", "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", inputPath("VID_5S_720")]);
    ff(["-ss", "0", "-i", v, "-t", "10", "-vf", scale, "-an", "-map_metadata", "-1", "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", inputPath("VID_10S_720")]);
    ff(["-i", inputPath("VID_5S_720"), "-frames:v", "1", "-q:v", "2", inputPath("VID_FIRST_FRAME")]);
    // Template « ski » (clip d'illustration 716×1284 du site, chat roux) → 720×1290.
    ff(["-i", path.join(ROOT, "assets/examples-src/roi-des-pistes.mp4"), "-vf", "scale=720:-2:flags=lanczos", "-an", "-map_metadata", "-1", "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", inputPath("TPL_SKI")]);
    ff(["-i", inputPath("TPL_SKI"), "-frames:v", "1", "-q:v", "2", inputPath("TPL_SKI_FIRST_FRAME")]);
    // Chat de démonstration (image générée, pas un vrai animal) pour le remplacement dans la vidéo du client.
    ff(["-i", path.join(ROOT, "assets/examples-src/before.png"), "-q:v", "2", inputPath("DEMO_CAT")]);
    console.log(`✓ Entrées prêtes dans ${path.relative(ROOT, IN)} (STILL_SKI, STILL_SURF… viendront des tests A-P via « use-still »).`);
  },

  "dry-run"() {
    const t = find(pos[0] ?? die("id requis"));
    console.log(`${t.id} — ${t.goal}\nFournisseur : ${t.provider} · ${t.endpoint}\nCoût estimé : ${usd(t.costUsd)} ≈ ${eur(t.costUsd)}\nApprend : ${t.learn}\n`);
    const missing = t.inputs.filter((n) => !existsSync(inputPath(n)));
    console.log("Fichiers envoyés au fournisseur :", t.inputs.map((n) => `${n} (${FILES[n]})`).join(", "));
    if (missing.length) console.log("⚠ manquants :", missing.join(", "), "→ lancer « prepare » ou les tests I2V-P d'abord.");
    console.log("\nRequête :\n" + JSON.stringify(t.input, null, 2));
    console.log("\n(rien n'a été envoyé)");
  },

  async run() {
    const t = find(pos[0] ?? die("id requis"));
    if (opt.execute !== true) die("Ajoutez --execute pour dépenser réellement (sinon utilisez dry-run).");
    if (process.env.RD_ALLOW_SPEND !== "true") die("Verrou fermé : RD_ALLOW_SPEND=true absent de .env.local.");
    const budget = Number(process.env.RD_BUDGET_USD ?? 0);
    const spent = ledger().reduce((s, e) => s + e.costUsd, 0);
    if (!(budget > 0) || spent + t.costUsd > budget) die(`Budget insuffisant : engagé ${usd(spent)} + ${usd(t.costUsd)} > plafond ${usd(budget)} (RD_BUDGET_USD).`);
    if (t.input.step1) die("Test en deux étapes : lancer l'étape image puis la vidéo séparément (à automatiser après validation).");
    const missing = t.inputs.filter((n) => !existsSync(inputPath(n)) && JSON.stringify(t.input).includes(`@${n}`));
    if (missing.length) die(`Entrées manquantes : ${missing.join(", ")}`);
    const p = PROVIDERS[t.provider];
    const take = nextTake(t);
    const dir = path.join(OUT, t.family, t.id, `take-${take}`);
    mkdirSync(dir, { recursive: true });
    // Fichiers → URL / data URI, puis remplacement des "@NOM" dans la requête.
    const urls = {};
    for (const n of t.inputs) if (JSON.stringify(t.input).includes(`@${n}`)) urls[n] = await p.upload(inputPath(n));
    const body = JSON.parse(JSON.stringify(t.input), (_, v) => (typeof v === "string" && v.startsWith("@") && urls[v.slice(1)] ? urls[v.slice(1)] : v));
    addLedger({ id: t.id, take, provider: t.provider, endpoint: t.endpoint, costUsd: t.costUsd, at: new Date().toISOString(), status: "submitted" });
    writeFileSync(path.join(dir, "request.json"), JSON.stringify({ endpoint: t.endpoint, input: t.input }, null, 2)); // sans données ni clés
    const started = Date.now();
    let job = null, result;
    try {
      job = await p.submit(t.endpoint, body);
      console.log(`→ envoyé (${t.provider} ${job.id}), attente…`);
      result = await p.wait(job, { onTick: (s) => process.stdout.write(`\r  état : ${s}        `) });
    } catch (e) {
      // Aucune relance automatique : l'erreur est enregistrée telle quelle.
      const error = String(e instanceof Error ? e.message : e).slice(0, 1500);
      writeFileSync(path.join(dir, "meta.json"), JSON.stringify({ test: t.id, take, provider: t.provider, endpoint: t.endpoint, jobId: job?.id ?? null, seconds: Math.round((Date.now() - started) / 1000), costUsdEstimate: t.costUsd, charged: job ? "probable (vérifier le tableau de bord fal)" : "non (refusé à l'envoi)", output: null, error }, null, 2));
      setLedgerStatus(t.id, take, job ? "failed_after_submit" : "rejected", job ? t.costUsd : 0);
      console.log(`\n✗ ${t.id} : ${error}`);
      return false;
    }
    writeFileSync(path.join(dir, "response.json"), JSON.stringify(result, null, 2));
    const url = p.outputUrl(result);
    const ext = /\.(png|jpe?g|webp)(\?|$)/i.test(url ?? "") ? path.extname(new URL(url).pathname) : ".mp4";
    if (url) execFileSync("curl", ["-sSL", "-o", path.join(dir, `output${ext}`), url]);
    writeFileSync(path.join(dir, "meta.json"), JSON.stringify({ test: t.id, take, provider: t.provider, endpoint: t.endpoint, jobId: job.id, seconds: Math.round((Date.now() - started) / 1000), costUsdEstimate: t.costUsd, output: url ? `output${ext}` : null }, null, 2));
    setLedgerStatus(t.id, take, "done", t.costUsd);
    console.log(`\n✓ ${path.relative(ROOT, dir)} (${Math.round((Date.now() - started) / 1000)} s)`);
    return true;
  },

  /** Plusieurs tests à la suite (ordre donné), budget vérifié avant chacun, aucune relance des échecs. */
  async batch() {
    if (!pos.length) die("ids requis");
    const ids = [...pos];
    for (const id of ids) {
      console.log(`\n━━ ${id} ━━`);
      pos.splice(0, pos.length, id);
      await commands.run();
    }
    pos.length = 0;
  },

  ssim() {
    const t = find(pos[0] ?? die("id requis"));
    const dir = path.join(OUT, t.family, t.id, `take-${opt.take ?? 1}`);
    const out = path.join(dir, "output.mp4");
    const srcName = t.inputs.find((n) => n.startsWith("VID") || n.startsWith("TPL"));
    if (!srcName || !existsSync(out)) die("Il faut un test V2V terminé (output.mp4) avec une vidéo source.");
    const r = spawnSync("ffmpeg", ["-i", out, "-i", inputPath(srcName), "-lavfi", "[0:v]scale=720:1280,fps=30[a];[1:v]scale=720:1280,fps=30[b];[a][b]ssim;[0:v]scale=720:1280,fps=30[c];[1:v]scale=720:1280,fps=30[d];[c][d]psnr", "-f", "null", "-"], { encoding: "utf8" });
    const ssim = r.stderr.match(/SSIM .*All:([\d.]+)/)?.[1], psnr = r.stderr.match(/PSNR .*average:([\d.inf]+)/)?.[1];
    console.log(`${t.id} take ${opt.take ?? 1} — SSIM ${ssim ?? "?"} (1 = identique) · PSNR ${psnr ?? "?"} dB`);
    console.log("Note : le chat change par construction ; un SSIM élevé signifie que le décor et le cadrage sont conservés.");
  },

  /** Une image générée par un test « image préparée » devient l'entrée d'autres tests (ex. STILL_SKI). */
  "use-still"() {
    const t = find(pos[0] ?? die("id requis"));
    const name = pos[1] ?? die("nom d'entrée requis (STILL_SKI, STILL_SURF, STILL_DANSE, STILL_SKI_LANDED)");
    if (!name.startsWith("STILL_")) die("seules les entrées STILL_* peuvent venir d'un test");
    const dir = path.join(OUT, t.family, t.id, `take-${opt.take ?? 1}`);
    const meta = existsSync(path.join(dir, "meta.json")) ? JSON.parse(readFileSync(path.join(dir, "meta.json"), "utf8")) : null;
    if (!meta?.output) die("ce test n'a pas encore d'image produite");
    ff(["-i", path.join(dir, meta.output), "-q:v", "2", inputPath(name)]);
    console.log(`✓ ${name} ← ${t.id} prise ${opt.take ?? 1}`);
  },

  /** Page de comparaison : vidéo d'origine + toutes les prises, par cas d'usage, lecture synchronisée, notes. */
  report() {
    const esc = (x) => String(x ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const rel = (p) => path.relative(HERE, p).split(path.sep).join("/");
    const media = (file) => /\.(mp4|mov|webm)$/i.test(file) ? `<video src="${esc(file)}" muted loop playsinline controls preload="metadata"></video><span class="tag">▶ VIDÉO</span>` : `<img src="${esc(file)}" alt=""><span class="tag" style="background:#e5d6bd">IMAGE (étape intermédiaire)</span>`;
    const originals = [["Vidéo d'origine (480p)", "VID_5S_480"], ["Photo — visage", "REF_FACE"], ["Photo — corps", "REF_BODY"], ["Template ski (chat roux)", "TPL_SKI"]]
      .filter(([, n]) => existsSync(inputPath(n)))
      .map(([label, n]) => `<article class="card orig" data-id="${n}"><div class="m">${media(rel(inputPath(n)))}</div><h3>${esc(label)}</h3><label><input type="checkbox" class="pick"> comparer</label></article>`).join("");
    const sections = ["A", "B", "C"].map((fam) => {
      const only = opt.only ? String(opt.only).split(",").map((x) => x.trim()).filter(Boolean) : null;
      const cards = TESTS.filter((t) => t.family === fam && (!only || only.some((p) => t.id.startsWith(p)))).flatMap((t) => {
        const tdir = path.join(OUT, fam, t.id);
        const takes = existsSync(tdir) ? readdirSafe(tdir).filter((d) => d.startsWith("take-")) : [];
        if (!takes.length && opt.only) return [];
        if (!takes.length) return [`<article class="card todo"><div class="m empty">pas encore généré</div><h3>${esc(t.id)}${t.premium ? " ★" : ""}</h3><p class="meta">${esc(t.goal)}<br>${esc(t.provider)} · ${esc(t.endpoint)} · estimé $${t.costUsd.toFixed(2)}</p></article>`];
        return takes.map((take) => {
          const metaPath = path.join(tdir, take, "meta.json");
          const meta = existsSync(metaPath) ? JSON.parse(readFileSync(metaPath, "utf8")) : { output: null, error: "génération en cours…" };
          const out = meta.output ? rel(path.join(tdir, take, meta.output)) : null;
          const key = `${t.id}/${take}`;
          return `<article class="card" data-id="${esc(key)}"><div class="m">${out ? media(out) : `<div class="empty">échec</div>`}</div>${meta.error ? `<p class="err">Erreur : ${esc(meta.error)}</p>` : ""}
<h3>${esc(t.id)} · ${esc(take)}${t.premium ? " ★ haut de gamme" : ""}</h3>
<p class="meta">${esc(t.goal)}<br>${esc(t.provider)} · ${esc(t.endpoint)} · ${meta.seconds ?? "?"} s de génération · estimé $${t.costUsd.toFixed(2)}</p>
<details><summary>Prompt et paramètres</summary><pre>${esc(JSON.stringify(t.input, null, 2))}</pre></details>
<div class="score" data-key="${esc(key)}">${["Fidélité", fam === "A" ? "Mouvement" : "Vidéo d'origine conservée", "Réalisme", "Crédibilité de l'action"].map((c) => `<label>${c} <select data-c="${c}"><option></option>${[1, 2, 3, 4, 5].map((n) => `<option>${n}</option>`).join("")}</select></label>`).join("")}<textarea placeholder="Défauts, remarques…"></textarea></div>
<label><input type="checkbox" class="pick"> comparer</label></article>`;
        });
      });
      return cards.length ? `<h2>${esc(FAMILY_LABEL[fam])}</h2><div class="grid">${cards.join("")}</div>` : "";
    }).join("");
    const spent = ledger().reduce((s, e) => s + e.costUsd, 0);
    const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Benchmark vidéo — MyPetMovie</title><style>
body{font-family:system-ui,sans-serif;background:#fbf3e4;color:#2a1b33;margin:0;padding:20px 28px 120px}h1{margin:0}h2{margin-top:36px;border-bottom:3px solid #f2793a;padding-bottom:4px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:14px}.card{background:#fff;border-radius:12px;padding:10px;box-shadow:0 2px 10px rgb(0 0 0/.08)}
.card.todo{opacity:.55}.m{position:relative}.tag{position:absolute;top:8px;left:8px;background:#f2793a;color:#2a1b33;font-weight:800;font-size:11px;padding:2px 8px;border-radius:99px}.m video,.m img,.empty{width:100%;aspect-ratio:9/16;object-fit:contain;background:#1e1329;border-radius:8px;display:grid;place-items:center;color:#fbf3e4}
h3{font-size:14px;margin:8px 0 2px}.meta{font-size:12px;color:#5d4b68;margin:2px 0}pre{white-space:pre-wrap;font-size:11px}.score{display:grid;gap:4px;font-size:12px;margin:6px 0}
.score select{margin-left:4px}.err{font-size:11px;color:#b3261e;word-break:break-word}.score textarea{min-height:40px;font:inherit}#bar{position:fixed;left:0;right:0;bottom:0;background:#1e1329;color:#fbf3e4;padding:10px 20px;display:flex;gap:12px;align-items:center;flex-wrap:wrap}
#bar button{background:#f2793a;border:0;border-radius:8px;padding:8px 14px;font-weight:700;cursor:pointer}#cmp{position:fixed;inset:0;background:#1e1329;display:none;flex-direction:column;z-index:9}
#cmp .row{flex:1;display:flex;gap:8px;padding:12px;overflow:auto}#cmp .row>div{flex:1;min-width:200px;color:#fbf3e4;font-size:12px}#cmp video,#cmp img{width:100%;max-height:78vh;object-fit:contain}
#cmp .ctl{display:flex;gap:10px;align-items:center;padding:10px 16px;color:#fbf3e4}#cmp input[type=range]{flex:1}</style></head><body>
<h1>Benchmark vidéo — trois cas d'usage</h1><p class="meta">Généré le ${new Date().toLocaleString("fr-FR")} · engagé : $${spent.toFixed(2)} · Notes enregistrées dans ce navigateur (bouton « Exporter les notes »).</p>
<h2>Entrées d'origine</h2><div class="grid">${originals}</div>${sections}
<div id="bar"><span id="n">0 sélectionné(s)</span><button id="go">Comparer côte à côte</button><button id="exp">Exporter les notes</button></div>
<div id="cmp"><div class="row" id="row"></div><div class="ctl"><button id="pp">▶ / ❚❚</button><input type="range" id="pos" min="0" max="1000" value="0"><select id="sp"><option value="1">1×</option><option value="0.5">0,5×</option><option value="0.25">0,25×</option></select><button id="close">Fermer</button></div></div>
<script>
const KEY="mpm-bench-notes";const notes=JSON.parse(localStorage.getItem(KEY)||"{}");
document.querySelectorAll(".score").forEach(s=>{const k=s.dataset.key,n=notes[k]||{};s.querySelectorAll("select").forEach(x=>{x.value=n[x.dataset.c]||"";x.onchange=save});const t=s.querySelector("textarea");t.value=n.note||"";t.oninput=save;
function save(){notes[k]={...Object.fromEntries([...s.querySelectorAll("select")].map(x=>[x.dataset.c,x.value])),note:t.value};localStorage.setItem(KEY,JSON.stringify(notes))}});
const picks=()=>[...document.querySelectorAll(".pick:checked")].map(c=>c.closest(".card"));
document.addEventListener("change",e=>{if(e.target.classList.contains("pick"))document.getElementById("n").textContent=picks().length+" sélectionné(s)"});
document.getElementById("exp").onclick=()=>{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(notes,null,2)],{type:"application/json"}));a.download="notes-benchmark.json";a.click()};
let vids=[],master=null;
document.getElementById("go").onclick=()=>{const row=document.getElementById("row");row.innerHTML="";picks().forEach(c=>{const d=document.createElement("div");const m=c.querySelector(".m").firstElementChild.cloneNode();d.append(m);d.insertAdjacentHTML("beforeend","<p>"+c.querySelector("h3").textContent+"</p>");row.append(d)});
vids=[...row.querySelectorAll("video")];master=vids[0]||null;vids.forEach(v=>{v.loop=true;v.muted=true});document.getElementById("cmp").style.display="flex"};
document.getElementById("pp").onclick=()=>{if(!master)return;const play=master.paused;vids.forEach(v=>{v.currentTime=master.currentTime;play?v.play():v.pause()})};
document.getElementById("sp").onchange=e=>vids.forEach(v=>v.playbackRate=+e.target.value);
document.getElementById("pos").oninput=e=>{if(!master)return;const t=master.duration*e.target.value/1000;vids.forEach(v=>v.currentTime=Math.min(t,v.duration||t))};
setInterval(()=>{if(master&&!master.paused){vids.forEach(v=>{if(v!==master&&Math.abs(v.currentTime-master.currentTime)>0.15)v.currentTime=master.currentTime});document.getElementById("pos").value=1000*master.currentTime/(master.duration||1)}},200);
document.getElementById("close").onclick=()=>{vids.forEach(v=>v.pause());document.getElementById("cmp").style.display="none"};
</script></body></html>`;
    const file = path.join(HERE, opt.out ?? "report.html");
    writeFileSync(file, html);
    console.log(`✓ ${path.relative(ROOT, file)}`);
  },
};

function readdirSafe(dir) {
  try {
    return readdirSync(dir).sort();
  } catch {
    return [];
  }
}

function ledger() {
  return existsSync(LEDGER) ? JSON.parse(readFileSync(LEDGER, "utf8")) : [];
}
function setLedgerStatus(id, take, status, costUsd) {
  writeFileSync(LEDGER, JSON.stringify(ledger().map((e) => (e.id === id && e.take === take ? { ...e, status, costUsd } : e)), null, 2));
}
function addLedger(entry) {
  writeFileSync(LEDGER, JSON.stringify([...ledger(), entry], null, 2));
}
function nextTake(t) {
  let n = 1;
  while (existsSync(path.join(OUT, t.family, t.id, `take-${n}`))) n++;
  return n;
}

const fn = commands[cmd];
if (!fn) console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("*/")[0]);
else await fn();

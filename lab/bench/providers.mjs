/**
 * Clients minimalistes fal.ai et Kie.ai (API REST, sans dépendance).
 * Les clés viennent de l'environnement (FAL_KEY, KIE_API_KEY) — jamais écrites dans un fichier du projet, jamais
 * affichées. ATTENTION : ce code n'a encore jamais été exécuté contre les vraies API (aucune clé fournie) ; le
 * premier appel payant doit être le test le moins cher, et les réponses doivent être vérifiées à la main.
 *
 * Formats (docs lues le 2026-12-11) :
 *  - fal : POST https://queue.fal.run/<endpoint> (Authorization: Key <FAL_KEY>) → request_id, status_url, response_url.
 *          Statut IN_QUEUE | IN_PROGRESS | COMPLETED (vérifier le champ error). Fichiers : data URI (petits fichiers).
 *  - kie : POST https://api.kie.ai/api/v1/jobs/createTask {model, input} (Authorization: Bearer <KIE_API_KEY>) → data.taskId ;
 *          GET /api/v1/jobs/recordInfo?taskId= → state waiting|queuing|generating|success|fail, resultJson.resultUrls.
 *          Fichiers : POST https://kieai.redpandaai.co/api/file-stream-upload (supprimés après 24 h).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

const MIME = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".mp4": "video/mp4", ".mov": "video/quicktime" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function requireKey(name) {
  const v = process.env[name];
  if (!v) throw new Error(`${name} absente : ajoutez-la dans .env.local (jamais dans le code ni dans le chat).`);
  return v;
}

// ───────── fal.ai ─────────
export const fal = {
  /**
   * Images : data URI (rien n'est stocké chez fal avec X-Fal-Store-IO: 0).
   * Vidéos : certains modèles (Kling) refusent les data URI (« Failed to load video ») → stockage temporaire fal
   * (même procédé que le client officiel fal-js), avec demande d'expiration après 24 h.
   */
  async upload(file) {
    const buf = readFileSync(file);
    if (/\.(mp4|mov)$/i.test(file)) return fal.uploadToStorage(file, buf);
    if (buf.length > 20 * 1024 * 1024) throw new Error(`Fichier trop gros pour un data URI (${file}) : réduire ou utiliser le stockage fal.`);
    return `data:${MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream"};base64,${buf.toString("base64")}`;
  },
  async uploadToStorage(file, buf) {
    const contentType = MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream";
    const init = await fetch("https://rest.alpha.fal.ai/storage/upload/initiate?storage_type=fal-cdn-v3", {
      method: "POST",
      headers: {
        Authorization: `Key ${requireKey("FAL_KEY")}`, "Content-Type": "application/json",
        "X-Fal-Object-Lifecycle-Preference": JSON.stringify({ expiration_duration_seconds: 86400 }),
      },
      body: JSON.stringify({ content_type: contentType, file_name: path.basename(file) }),
    });
    const j = await init.json().catch(() => ({}));
    if (!init.ok || !j.upload_url || !j.file_url) throw new Error(`fal stockage : ${init.status} ${JSON.stringify(j).slice(0, 300)}`);
    const put = await fetch(j.upload_url, { method: "PUT", headers: { "Content-Type": contentType }, body: buf });
    if (!put.ok) throw new Error(`fal stockage (envoi) : ${put.status}`);
    return j.file_url;
  },
  async submit(endpoint, input) {
    const res = await fetch(`https://queue.fal.run/${endpoint}`, {
      method: "POST",
      // X-Fal-Store-IO: 0 → fal ne conserve pas les entrées/sorties de la requête (données du client).
      headers: { Authorization: `Key ${requireKey("FAL_KEY")}`, "Content-Type": "application/json", "X-Fal-Store-IO": "0" },
      body: JSON.stringify(input),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.request_id) throw new Error(`fal submit ${res.status} : ${JSON.stringify(j).slice(0, 400)}`);
    return { id: j.request_id, statusUrl: j.status_url, responseUrl: j.response_url };
  },
  async wait(job, { timeoutMs = 30 * 60_000, onTick } = {}) {
    const headers = { Authorization: `Key ${requireKey("FAL_KEY")}`, "X-Fal-Store-IO": "0" };
    const start = Date.now();
    for (;;) {
      const s = await (await fetch(job.statusUrl, { headers })).json().catch(() => ({}));
      onTick?.(s.status);
      if (s.status === "COMPLETED") break;
      if (Date.now() - start > timeoutMs) throw new Error("fal : délai dépassé");
      await sleep(5000);
    }
    const res = await fetch(job.responseUrl, { headers });
    const r = await res.json().catch(() => ({}));
    if (!res.ok || r.error || r.detail) throw new Error(`fal : échec ${res.status} ${JSON.stringify(r.error ?? r.detail ?? r).slice(0, 600)}`);
    return r;
  },
  /** URL du média produit (vidéo ou image) dans une réponse fal. */
  outputUrl(r) {
    return r.video?.url ?? r.images?.[0]?.url ?? r.image?.url ?? null;
  },
};

// ───────── Kie.ai ─────────
export const kie = {
  async upload(file) {
    const form = new FormData();
    form.append("file", new Blob([readFileSync(file)], { type: MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream" }), path.basename(file));
    form.append("uploadPath", "mypetmovie-rd");
    const res = await fetch("https://kieai.redpandaai.co/api/file-stream-upload", {
      method: "POST", headers: { Authorization: `Bearer ${requireKey("KIE_API_KEY")}` }, body: form,
    });
    const j = await res.json().catch(() => ({}));
    const url = j?.data?.downloadUrl ?? j?.data?.fileUrl;
    if (!url) throw new Error(`kie upload : ${JSON.stringify(j).slice(0, 300)}`);
    return url;
  },
  async submit(model, input) {
    const res = await fetch("https://api.kie.ai/api/v1/jobs/createTask", {
      method: "POST",
      headers: { Authorization: `Bearer ${requireKey("KIE_API_KEY")}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model, input }),
    });
    const j = await res.json().catch(() => ({}));
    if (j.code !== 200 || !j.data?.taskId) throw new Error(`kie createTask ${j.code ?? res.status} : ${j.msg ?? JSON.stringify(j).slice(0, 300)}`);
    return { id: j.data.taskId };
  },
  async wait(job, { timeoutMs = 30 * 60_000, onTick } = {}) {
    const start = Date.now();
    for (;;) {
      const j = await (await fetch(`https://api.kie.ai/api/v1/jobs/recordInfo?taskId=${encodeURIComponent(job.id)}`, {
        headers: { Authorization: `Bearer ${requireKey("KIE_API_KEY")}` },
      })).json();
      const d = j.data ?? {};
      onTick?.(d.state);
      if (d.state === "success") return { ...d, result: JSON.parse(d.resultJson || "{}") };
      if (d.state === "fail") throw new Error(`kie : échec ${d.failCode ?? ""} ${d.failMsg ?? ""}`);
      if (Date.now() - start > timeoutMs) throw new Error("kie : délai dépassé");
      await sleep(5000);
    }
  },
  outputUrl(r) {
    return r.result?.resultUrls?.[0] ?? null;
  },
};

export const PROVIDERS = { fal, kie };

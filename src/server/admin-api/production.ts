import "server-only";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { audit } from "../auth";
import { syncAllPending } from "../admin";
import { db, newId, nowIso } from "../db";
import { env } from "../env";
import { AppError, json } from "../errors";
import { ffmpeg } from "../media/assemble";
import { templateReferenceVideo } from "../orders";
import { clampSeconds, falBudget, MAGI2_MAX_SECONDS, MAGI2_MIN_SECONDS, MAGI2_USD_PER_SECOND } from "../providers/fal";
import { configuredProviderId, resolveGenerationProvider, type GenerationRequest } from "../providers/generation";
import { storage } from "../storage";
import { listTemplateRows } from "../templates";
import { SPECIES, type Species } from "@/lib/types";
import type { AdminHandler } from "./context";

/**
 * Section « production » — essais de film depuis l'administration (routes /api/admin/production/…).
 * Permet de tester le vrai fournisseur (Magi-2) sans passer par une commande : photos, vidéo de référence,
 * aventure, durée et texte libre. Les fichiers restent dans data/private/tests/ (jamais servis publiquement).
 */

const MAX_PHOTOS = 10;
const MAX_VIDEO_BYTES = 300 * 1024 * 1024;

function config() {
  const providerId = configuredProviderId("video");
  let ready = true;
  let problem: string | null = null;
  try {
    resolveGenerationProvider(providerId);
  } catch (e) {
    ready = false;
    problem = (e as Error).message;
  }
  return {
    videoProvider: providerId,
    real: providerId !== "mock",
    ready,
    problem,
    allowPaid: env.allowPaidGeneration,
    scope: env.paidGenerationScope,
    ...falBudget(),
    usdPerSecond: MAGI2_USD_PER_SECOND,
    minSeconds: MAGI2_MIN_SECONDS,
    maxSeconds: MAGI2_MAX_SECONDS,
  };
}

function tests() {
  const rows = db()
    .prepare(
      `SELECT id, provider, status, progress, simulated, estimated_cost_cents AS estimatedCostCents, actual_cost_cents AS actualCostCents,
        error_code AS errorCode, error_message AS errorMessage, test_info AS info, created_at AS createdAt, completed_at AS completedAt,
        CASE WHEN result_file IS NOT NULL THEN '/api/admin/jobs/' || id || '/result' END AS resultUrl
       FROM generation_jobs WHERE order_id IS NULL AND test_info IS NOT NULL ORDER BY created_at DESC LIMIT 100`
    )
    .all() as { info: string | null }[];
  return rows.map((r) => ({ ...r, info: r.info ? JSON.parse(r.info) : null }));
}

/** Photo ré-encodée en JPEG sans métadonnées, comme les photos des clients. */
async function savePhoto(dir: string, index: number, file: File): Promise<string> {
  if (file.size > 25 * 1024 * 1024) throw new AppError("photo_too_large", 413);
  const out = await sharp(Buffer.from(await file.arrayBuffer()))
    .rotate()
    .resize(2048, 2048, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 88, mozjpeg: true })
    .toBuffer()
    .catch(() => null);
  if (!out) throw new AppError("photo_invalid");
  const key = `${dir}/photo-${index + 1}.jpg`;
  storage.write(key, out);
  return key;
}

/** Vidéo ré-encodée (MP4 H.264, 720 px de large au plus, sans son ni métadonnées, 30 s max). */
async function saveVideo(dir: string, file: File): Promise<string> {
  if (file.size > MAX_VIDEO_BYTES) throw new AppError("media_too_large", 413);
  const tmp = mkdtempSync(path.join(os.tmpdir(), "mpm-ref-"));
  try {
    const input = path.join(tmp, "in");
    writeFileSync(input, Buffer.from(await file.arrayBuffer()));
    const key = `${dir}/reference.mp4`;
    storage.write(key, Buffer.alloc(0)); // crée le dossier
    await ffmpeg(["-i", input, "-t", String(MAGI2_MAX_SECONDS), "-map", "0:v:0", "-map_metadata", "-1", "-vf", "scale='min(720,iw)':-2", "-an",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", storage.path(key)]).catch(() => {
      throw new AppError("media_invalid");
    });
    return key;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

export const handle: AdminHandler = async ({ method, path: p, request, actor }) => {
  if (p[0] !== "production") return null;
  const [, a, b] = p;

  if (a === "magi" && !b && method === "GET") {
    await syncAllPending();
    const templates = listTemplateRows().map((t) => {
      const production = JSON.parse(t.production) as Record<string, unknown>;
      return {
        slug: t.slug,
        title: (JSON.parse(t.translations) as Record<string, { title?: string }>).fr?.title ?? t.slug,
        durationSeconds: Number(production.durationSeconds ?? 20),
        scenePrompt: String(production.scenePrompt ?? ""),
        hasReferenceVideo: Boolean(templateReferenceVideo(production)),
      };
    });
    return json({ config: config(), templates, tests: tests() });
  }

  if (a === "magi" && b === "test" && method === "POST") {
    const form = await request.formData().catch(() => null);
    if (!form) throw new AppError("media_invalid");
    const photos = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
    if (!photos.length) throw new AppError("photos_required");
    if (photos.length > MAX_PHOTOS) throw new AppError("too_many_photos");
    const video = form.get("video");
    const slug = String(form.get("templateSlug") ?? "");
    const template = slug ? listTemplateRows().find((t) => t.slug === slug) : undefined;
    const production = template ? (JSON.parse(template.production) as Record<string, unknown>) : {};
    const species = (SPECIES as readonly string[]).includes(String(form.get("species"))) ? (String(form.get("species")) as Species) : "cat";
    const name = String(form.get("name") ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 30);
    const seconds = clampSeconds(Number(form.get("durationSeconds") ?? production.durationSeconds ?? 20));
    const useScene = form.get("useTemplatePrompt") !== "false";
    const prompt = String(form.get("prompt") ?? "").replace(/[\u0000-\u0008\u000b-\u001f]/g, "").trim().slice(0, 1500);
    const useTemplateVideo = form.get("useTemplateVideo") === "true";

    const testId = newId();
    const dir = `private/tests/${testId}`;
    const referenceFiles: string[] = [];
    for (const [i, f] of photos.entries()) referenceFiles.push(await savePhoto(dir, i, f));

    let referenceVideo: string | null = null;
    let referenceVideoMode: "template" | "edit" = "template";
    if (video instanceof File && video.size > 0) {
      referenceVideo = await saveVideo(dir, video);
      referenceVideoMode = "edit"; // vidéo envoyée ici = vraie vidéo de l'animal à modifier
    } else if (useTemplateVideo) {
      referenceVideo = templateReferenceVideo(production);
    }

    const req: GenerationRequest = {
      kind: "video",
      orderId: null,
      templateSlug: template?.slug ?? "sur-mesure",
      scenePrompt: useScene ? String(production.scenePrompt ?? "") : "",
      customPrompt: prompt || null,
      animals: [{ name, species, referenceFiles }],
      output: { aspectRatio: "9:16", durationSeconds: seconds, resolution: "1080p" },
      referenceVideo,
      referenceVideoMode,
    };
    if (!req.scenePrompt && !req.customPrompt) throw new AppError("custom_prompt_required");

    const provider = resolveGenerationProvider(configuredProviderId("video"));
    const { providerJobId, estimatedCostCents } = await provider.submit(req);
    const info = {
      template: template?.slug ?? null,
      seconds,
      prompt: req.customPrompt,
      scenePrompt: req.scenePrompt,
      photos: referenceFiles.length,
      referenceVideo: referenceVideo ? referenceVideoMode : null,
      species,
      name,
      by: actor.name,
    };
    const now = nowIso();
    db()
      .prepare(
        `INSERT INTO generation_jobs (id, order_id, kind, provider, provider_job_id, status, progress, attempt, simulated, estimated_cost_cents, test_info, created_at, updated_at)
         VALUES (?, NULL, 'video', ?, ?, 'queued', 0, 1, ?, ?, ?, ?, ?)`
      )
      .run(testId, provider.id, providerJobId, provider.simulated ? 1 : 0, estimatedCostCents, JSON.stringify(info), now, now);
    audit(actor, "job.test", `Essai de film ${provider.id} (${seconds} s)`, "job", testId, info);
    return json({ config: config(), tests: tests() }, 201);
  }

  return null;
};

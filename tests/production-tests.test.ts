import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

// Essais de film depuis l'administration, en simulation (aucun fournisseur payant, aucun appel réseau).
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
  headers: async () => new Headers({ host: "localhost:3000" }),
}));
vi.mock("next/cache", () => ({ revalidateTag: () => {}, unstable_cache: (f: unknown) => f }));

const { handle } = await import("@/server/admin-api/production");
const { db } = await import("@/server/db");
const { storage } = await import("@/server/storage");
const { setMockSettings } = await import("@/server/settings");
const { AppError } = await import("@/server/errors");

const actor = { id: "u1", name: "Test", email: "t@example.com", role: "owner" as const };
const ctx = (method: string, p: string[], request = new Request("http://localhost:3000/api/admin/" + p.join("/"), { method })) => ({
  request, method, path: p, url: new URL(request.url), actor, body: async <T,>() => ({}) as T,
});

async function jpeg() {
  const buf = await sharp({ create: { width: 500, height: 500, channels: 3, background: "#b5703c" } }).jpeg().toBuffer();
  return new File([new Uint8Array(buf)], "chat.jpg", { type: "image/jpeg" });
}
function mp4() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "mpm-vid-"));
  const out = path.join(dir, "clip.mp4");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=orange:s=320x568:d=2:r=24", "-metadata", "title=secret", "-c:v", "libx264", "-pix_fmt", "yuv420p", out]);
  return new File([new Uint8Array(readFileSync(out))], "clip.mp4", { type: "video/mp4" });
}

describe("essais de film (administration)", () => {
  it("lance un essai simulé avec photo, vidéo, durée et texte, puis l'affiche dans la liste", async () => {
    setMockSettings({ imageLatencyMs: 0, videoLatencyMs: 0, failureRate: 0 });
    const form = new FormData();
    form.append("photos", await jpeg());
    form.append("video", mp4());
    form.append("templateSlug", "roi-des-pistes");
    form.append("durationSeconds", "12");
    form.append("prompt", "The cat waves at the camera.");
    form.append("species", "cat");
    const req = new Request("http://localhost:3000/api/admin/production/magi/test", { method: "POST", body: form });
    const res = (await handle(ctx("POST", ["production", "magi", "test"], req)))!;
    expect(res.status).toBe(201);

    const job = db().prepare("SELECT * FROM generation_jobs WHERE test_info IS NOT NULL ORDER BY created_at DESC").get() as { id: string; provider: string; simulated: number; test_info: string };
    expect(job.provider).toBe("mock");
    expect(job.simulated).toBe(1);
    const info = JSON.parse(job.test_info);
    expect(info).toMatchObject({ template: "roi-des-pistes", seconds: 12, prompt: "The cat waves at the camera.", photos: 1, referenceVideo: "edit" });
    // Fichiers rangés dans le stockage privé ; la vidéo est ré-encodée sans ses métadonnées.
    const video = storage.path(`private/tests/${job.id}/reference.mp4`);
    const probe = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format_tags", "-of", "json", video]).toString();
    expect(probe).not.toContain("secret");
    expect(storage.exists(`private/tests/${job.id}/photo-1.jpg`)).toBe(true);

    const list = await (await handle(ctx("GET", ["production", "magi"])))!.json();
    expect(list.config.videoProvider).toBe("mock");
    expect(list.tests[0].status).toBe("completed");
    expect(list.tests[0].resultUrl).toContain(job.id);
  });

  it("refuse un essai sans photo ou sans scène", async () => {
    const run = async (form: FormData) => {
      try {
        await handle(ctx("POST", ["production", "magi", "test"], new Request("http://localhost/x", { method: "POST", body: form })));
        return "ok";
      } catch (e) {
        return e instanceof AppError ? e.code : String(e);
      }
    };
    expect(await run(new FormData())).toBe("photos_required");
    const f = new FormData();
    f.append("photos", await jpeg());
    expect(await run(f)).toBe("custom_prompt_required");
  });
});

import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Magi-2 configuré pour le film, autorisé, avec une fausse clé : AUCUN appel réseau réel (fetch est remplacé).
process.env.VIDEO_GENERATION_PROVIDER = "magi2";
process.env.ALLOW_PAID_GENERATION = "true";
process.env.FAL_KEY = "test-key-not-real";
process.env.GENERATION_BUDGET_USD = "1.5";

const { db } = await import("@/server/db");
const { AppError } = await import("@/server/errors");
const fal = await import("@/server/providers/fal");
const { resolveGenerationProvider } = await import("@/server/providers/generation");
const orders = await import("@/server/orders");
const { setMockSettings } = await import("@/server/settings");
const { storage } = await import("@/server/storage");
const { getCatalog } = await import("@/server/templates");
type GenerationRequest = import("@/server/providers/generation").GenerationRequest;

const calls: { url: string; init?: RequestInit }[] = [];
let queueStatus = "IN_QUEUE";
let submitStatus = 200;

beforeEach(() => {
  calls.length = 0;
  queueStatus = "IN_QUEUE";
  submitStatus = 200;
  db().exec("DELETE FROM fal_jobs");
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    if (url.startsWith("https://queue.fal.run/sand-ai/magi-2/reference-to-video") && init?.method === "POST") {
      if (submitStatus !== 200) return new Response('{"detail":"Failed to load input"}', { status: submitStatus });
      return Response.json({ request_id: "req1", status_url: "https://queue.fal.run/sand-ai/magi-2/requests/req1/status", response_url: "https://queue.fal.run/sand-ai/magi-2/requests/req1" });
    }
    if (url.endsWith("/status")) return Response.json({ status: queueStatus });
    if (url.endsWith("/requests/req1")) return Response.json({ video: { url: "https://v3b.fal.media/files/out.mp4" } });
    if (url === "https://v3b.fal.media/files/out.mp4") return new Response(new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]));
    return new Response("not found", { status: 404 });
  }));
});
afterEach(() => vi.unstubAllGlobals());

async function photoKey(name: string): Promise<string> {
  const key = `private/tests/unit/${name}.jpg`;
  storage.write(key, await sharp({ create: { width: 400, height: 400, channels: 3, background: "#c87b3a" } }).jpeg().toBuffer());
  return key;
}

const request = async (seconds: number, extra: Partial<GenerationRequest> = {}): Promise<GenerationRequest> => ({
  kind: "video", orderId: null, templateSlug: "sur-mesure", scenePrompt: "The cat skis down a slope.", customPrompt: "It waves at the camera.",
  animals: [{ name: "Moka", species: "cat", referenceFiles: [await photoKey("a"), await photoKey("b")] }],
  output: { aspectRatio: "9:16", durationSeconds: seconds, resolution: "1080p" },
  ...extra,
});

const code = async (fn: () => unknown) => {
  try {
    await fn();
    return "ok";
  } catch (e) {
    return e instanceof AppError ? e.code : String((e as Error).message);
  }
};

describe("Magi-2 : verrous", () => {
  it("reste refusé sans ALLOW_PAID_GENERATION", () => {
    expect(() => resolveGenerationProvider("magi2", false)).toThrow(/payant/);
    const p = resolveGenerationProvider("magi2", true);
    expect(p.paid).toBe(true);
    expect(p.simulated).toBe(false);
  });
  it("ne fait pas d'aperçu image", async () => {
    expect(await code(async () => new fal.Magi2Provider().submit({ ...(await request(5)), kind: "preview_image" }))).toMatch(/que le film/);
  });
});

describe("Magi-2 : demande", () => {
  it("borne la durée entre 4 et 30 s", () => {
    expect(fal.clampSeconds(2)).toBe(4);
    expect(fal.clampSeconds(45)).toBe(30);
    expect(fal.clampSeconds(12.4)).toBe(12);
  });
  it("construit un prompt générique : scène + texte libre, identité par les photos", async () => {
    const prompt = fal.buildMagiPrompt(await request(5));
    expect(prompt).toContain("skis down a slope");
    expect(prompt).toContain("waves at the camera");
    expect(prompt).toContain("reference images");
    expect(prompt).not.toMatch(/somali/i);
    const edit = fal.buildMagiPrompt(await request(5, { referenceVideo: "x.mp4", referenceVideoMode: "edit" }));
    expect(edit).toMatch(/Reproduce the reference video exactly/);
    const tpl = fal.buildMagiPrompt(await request(5, { referenceVideo: "x.mp4", referenceVideoMode: "template" }));
    expect(tpl).toMatch(/must be replaced by/);
  });
  it("répartit au plus 10 photos entre les animaux", () => {
    const req = {
      animals: [
        { name: "A", species: "cat", referenceFiles: Array.from({ length: 8 }, (_, i) => `a${i}`) },
        { name: "B", species: "dog", referenceFiles: Array.from({ length: 8 }, (_, i) => `b${i}`) },
      ],
    } as unknown as GenerationRequest;
    const picked = fal.pickReferenceImages(req);
    expect(picked).toHaveLength(10);
    expect(picked.filter((p) => p.startsWith("b"))).toHaveLength(5);
  });
});

describe("Magi-2 : envoi, plafond et résultat", () => {
  it("envoie sans conservation de données, réserve le coût et refuse au-delà du plafond", async () => {
    const p = new fal.Magi2Provider();
    const { providerJobId, estimatedCostCents } = await p.submit(await request(10)); // 1,00 $
    expect(estimatedCostCents).toBeGreaterThan(80);
    const submit = calls.find((c) => c.init?.method === "POST")!;
    expect((submit.init!.headers as Record<string, string>)["X-Fal-Store-IO"]).toBe("0");
    const body = JSON.parse(String(submit.init!.body));
    expect(body.duration).toBe(10);
    expect(body.aspect_ratio).toBe("9:16");
    expect(body.reference_image_urls[0]).toMatch(/^data:image\/jpeg;base64,/);
    expect(fal.falBudget().spentUsd).toBeCloseTo(1);
    // 1,00 $ + 0,60 $ > 1,50 $ : refusé AVANT tout appel.
    const before = calls.length;
    expect(await code(async () => p.submit(await request(6)))).toBe("generation_budget_reached");
    expect(calls.length).toBe(before);
    expect(providerJobId).toMatch(/^magi2_/);
  });

  it("libère la réservation si fal refuse la demande à l'entrée", async () => {
    submitStatus = 422;
    const p = new fal.Magi2Provider();
    expect(await code(async () => p.submit(await request(10)))).toMatch(/422/);
    expect(fal.falBudget().spentUsd).toBe(0);
  });

  it("suit la file d'attente puis rapatrie la vidéo dans le stockage privé", async () => {
    const p = new fal.Magi2Provider();
    const { providerJobId } = await p.submit(await request(5));
    db().prepare("UPDATE fal_jobs SET last_poll_ms = 0").run();
    expect((await p.poll(providerJobId)).status).toBe("queued");
    queueStatus = "COMPLETED";
    db().prepare("UPDATE fal_jobs SET last_poll_ms = 0").run();
    const done = await p.poll(providerJobId);
    expect(done.status).toBe("completed");
    expect(done.resultFile).toMatch(/^private\/generated\/tests\/magi2_.*\.mp4$/);
    expect(storage.exists(done.resultFile!)).toBe(true);
    // Interrogations suivantes : plus aucun appel réseau.
    const n = calls.length;
    expect((await p.poll(providerJobId)).status).toBe("completed");
    expect(calls.length).toBe(n);
  });
});

describe("commandes : qui déclenche un vrai film", () => {
  async function paidOrder(realGeneration: boolean) {
    setMockSettings({ imageLatencyMs: 0, videoLatencyMs: 0, failureRate: 0 });
    const { order, token } = orders.createOrder("fr");
    const view = orders.toOrderView(order, token);
    const buf = await sharp({ create: { width: 600, height: 600, channels: 3, background: "#e8893c" } }).jpeg().toBuffer();
    await orders.addPhoto(order, view.animals[0].id, new File([new Uint8Array(buf)], "p.jpg", { type: "image/jpeg" }));
    orders.setAdventure(order, { templateId: getCatalog("fr").templates.find((t) => t.slug === "roi-des-pistes")!.id });
    await orders.startPreview(orders.getOrderById(order.id)!);
    await orders.syncOrder(orders.getOrderById(order.id)!);
    await orders.payForVideo(orders.getOrderById(order.id)!, token, { email: "test@example.com", method: "card" }, { realGeneration });
    return orders.latestJob(order.id, "video")!;
  }
  it("l'aperçu reste simulé ; le film part chez Magi-2 seulement pour une commande autorisée", async () => {
    // Film de 20 s = 2 $ : au-delà du plafond de 1,50 $, il n'est pas lancé (le client pourra relancer plus tard).
    expect(await paidOrder(true)).toBeUndefined();
    process.env.GENERATION_BUDGET_USD = "5";
    const remote = await paidOrder(false);
    expect(remote.provider).toBe("mock");
    const local = await paidOrder(true);
    expect(local.provider).toBe("magi2");
    expect(local.simulated).toBe(0);
  });
});

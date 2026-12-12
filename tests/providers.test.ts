import { describe, expect, it } from "vitest";
import { MockGenerationProvider, resolveGenerationProvider, type GenerationRequest } from "@/server/providers/generation";
import { resolvePaymentProvider } from "@/server/providers/payment";
import { setMockSettings } from "@/server/settings";
import { storage } from "@/server/storage";
import { decrypt, encrypt, safeEqual } from "@/server/secrets";
import { isCompatible } from "@/lib/catalog";
import { createT, formatPrice, getMessages } from "@/i18n";

const request = (kind: GenerationRequest["kind"]): GenerationRequest => ({
  kind, orderId: null, templateSlug: "roi-des-pistes", scenePrompt: "", customPrompt: null, animals: [],
  output: { aspectRatio: "9:16", durationSeconds: 20, resolution: "1080p" },
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("garde-fou anti-dépense", () => {
  it("utilise la simulation par défaut", () => {
    const provider = resolveGenerationProvider();
    expect(provider.id).toBe("mock");
    expect(provider.simulated).toBe(true);
    expect(provider.paid).toBe(false);
  });
  it("refuse tout fournisseur inconnu, même avec l'autorisation de dépense", () => {
    expect(() => resolveGenerationProvider("seedance", true)).toThrow(/inconnu/);
    expect(() => resolveGenerationProvider("kling", false)).toThrow(/inconnu/);
    expect(() => resolvePaymentProvider("stripe")).toThrow(/inconnu/);
  });
});

describe("fournisseur de simulation", () => {
  it("passe par file d'attente → en cours → terminé selon la latence configurée", async () => {
    setMockSettings({ imageLatencyMs: 0, videoLatencyMs: 900, failureRate: 0 });
    const provider = new MockGenerationProvider();
    const { providerJobId, estimatedCostCents } = await provider.submit(request("video"));
    expect(estimatedCostCents).toBeGreaterThan(0);
    expect((await provider.poll(providerJobId)).status).toBe("queued");
    await wait(450);
    const mid = await provider.poll(providerJobId);
    expect(mid.status).toBe("processing");
    expect(mid.progress).toBeGreaterThan(0);
    expect(mid.progress).toBeLessThan(1);
    await wait(700);
    const done = await provider.poll(providerJobId);
    expect(done).toMatchObject({ status: "completed", progress: 1 });
    expect(storage.exists(done.resultFile!)).toBe(true);
    expect(done.actualCostCents).toBeGreaterThan(0);
    setMockSettings({ videoLatencyMs: 0 });
  });

  it("produit une image d'aperçu locale et simule les échecs", async () => {
    const provider = new MockGenerationProvider();
    const ok = await provider.poll((await provider.submit(request("preview_image"))).providerJobId);
    expect(ok.status).toBe("completed");
    expect(ok.resultFile).toMatch(/^private\/generated\/tests\/.+\.webp$/);

    setMockSettings({ failureRate: 1 });
    const ko = await provider.poll((await provider.submit(request("video"))).providerJobId);
    expect(ko).toMatchObject({ status: "failed", errorCode: "simulated_failure" });
    setMockSettings({ failureRate: 0 });
    expect((await provider.poll("mock_inconnu")).status).toBe("failed");
  });
});

describe("utilitaires", () => {
  it("le stockage refuse de sortir de ses dossiers", () => {
    expect(() => storage.path("private/../../secret.txt")).toThrow();
    expect(() => storage.path("ailleurs/fichier.txt")).toThrow();
    expect(storage.path("private/uploads/a.jpg")).toContain("uploads");
  });
  it("chiffre et déchiffre le jeton du lien e-mail", () => {
    const secret = encrypt("jeton-secret");
    expect(secret).not.toContain("jeton-secret");
    expect(decrypt(secret)).toBe("jeton-secret");
    expect(decrypt(secret.slice(0, -2) + "xx")).toBeNull();
    expect(safeEqual("a", "a")).toBe(true);
    expect(safeEqual("a", "b")).toBe(false);
  });
  it("filtre les aventures selon le nombre d'animaux et les espèces", () => {
    const solo = { species: ["cat", "dog"] as const, minAnimals: 1, maxAnimals: 1 };
    expect(isCompatible({ ...solo, species: [...solo.species] }, [{ species: "cat" }])).toBe(true);
    expect(isCompatible({ ...solo, species: [...solo.species] }, [{ species: "cat" }, { species: "dog" }])).toBe(false);
    expect(isCompatible({ ...solo, species: [...solo.species] }, [{ species: "rabbit" }])).toBe(false);
  });
  it("traduit avec variables et formate les prix en euros", () => {
    const t = createT(getMessages("fr"));
    expect(t("create.stepOf", { n: 2 })).toBe("Étape 2 sur 3");
    expect(t("cle.absente")).toBe("cle.absente");
    expect(formatPrice(990, "EUR", "fr")).toMatch(/9,90\s€/);
  });
});

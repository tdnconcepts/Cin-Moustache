import sharp from "sharp";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { check, ensureDevice, hit, orderRules, previewRules, readDevice, record, resetLimits } from "@/server/limits";
import {
  addPhoto, createOrder, eraseCustomerData, erasePolicy, getOrderById, getOrderByToken, latestJob, payForVideo, purgeUnpaid,
  retryGeneration, setAdventure, startPreview, syncOrder, toOrderView,
} from "@/server/orders";
import { DEFAULT_LIMITS, getLimits, setLimits, setMockSettings } from "@/server/settings";
import { storage } from "@/server/storage";
import { getCatalog } from "@/server/templates";

async function photo(): Promise<File> {
  const buf = await sharp({ create: { width: 600, height: 600, channels: 3, background: "#e8893c" } }).jpeg().toBuffer();
  return new File([new Uint8Array(buf)], "photo.jpg", { type: "image/jpeg" });
}

const code = async (p: Promise<unknown> | (() => unknown)) => {
  try {
    await (typeof p === "function" ? p() : p);
  } catch (e) {
    return e instanceof AppError ? e.code : `autre:${e}`;
  }
  return "aucune erreur";
};

async function readyDraft() {
  const { order, token } = createOrder("fr");
  await addPhoto(order, toOrderView(order, token).animals[0].id, await photo());
  setAdventure(order, { templateId: getCatalog("fr").templates.find((t) => t.slug === "roi-des-pistes")!.id });
  return { id: order.id, token, fresh: () => getOrderById(order.id)! };
}

async function withPreview() {
  const o = await readyDraft();
  await startPreview(o.fresh());
  await syncOrder(o.fresh());
  return o;
}

async function delivered() {
  const o = await withPreview();
  await payForVideo(o.fresh(), o.token, { email: "client@exemple.fr", method: "card" });
  await syncOrder(o.fresh());
  return o;
}

const emails = (orderId: string, kind: string) =>
  (db().prepare("SELECT COUNT(*) AS n FROM emails WHERE order_id = ? AND kind = ?").get(orderId, kind) as { n: number }).n;
const DAY = 86_400_000;

beforeEach(() => {
  resetLimits();
  setLimits(DEFAULT_LIMITS);
  setMockSettings({ forceNextFailure: { preview_image: false, video: false }, failureRate: 0 });
});

describe("limites anti-abus", () => {
  it("refuse au-delà du maximum, puis accepte de nouveau à la fin de la fenêtre", () => {
    setLimits({ ordersPerHour: 2 });
    const t0 = 1_000_000;
    hit(orderRules("1.2.3.4"), t0);
    hit(orderRules("1.2.3.4"), t0 + 1);
    expect(() => hit(orderRules("1.2.3.4"), t0 + 2)).toThrowError("too_many_orders");
    // Une autre adresse n'est pas concernée.
    expect(() => hit(orderRules("5.6.7.8"), t0 + 2)).not.toThrow();
    // Une heure plus tard, le compteur repart.
    expect(() => hit(orderRules("1.2.3.4"), t0 + 3_600_001)).not.toThrow();
  });

  it("plafonne les aperçus gratuits par appareil et par adresse, sans compter une demande refusée", () => {
    setLimits({ previewsPerDeviceDay: 1, previewsPerAddressDay: 2 });
    const now = 5_000_000;
    const first = previewRules("9.9.9.9", "appareil-A-0123456789");
    check(first, now);
    record(first, now);
    // Même appareil : refusé. La vérification seule ne consomme rien.
    expect(() => check(previewRules("9.9.9.9", "appareil-A-0123456789"), now)).toThrowError("preview_limit");
    // Autre appareil, même adresse : accepté une fois, puis l'adresse est au maximum.
    hit(previewRules("9.9.9.9", "appareil-B-0123456789"), now);
    expect(() => check(previewRules("9.9.9.9", "appareil-C-0123456789"), now)).toThrowError("preview_limit");
    // Sans cookie, seul le plafond par adresse s'applique.
    expect(() => check(previewRules("8.8.8.8", null), now)).not.toThrow();
    expect(() => check(previewRules("9.9.9.9", "appareil-B-0123456789"), now + DAY + 1)).not.toThrow();
  });

  it("ne stocke aucune adresse en clair et reconnaît seulement un cookie d'appareil authentique", () => {
    hit(orderRules("203.0.113.77"));
    const rows = db().prepare("SELECT bucket FROM rate_limits").all() as { bucket: string }[];
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.some((r) => r.bucket.includes("203.0.113.77"))).toBe(false);

    const created = ensureDevice(new Request("http://localhost/"));
    expect(created.setCookie).toContain("HttpOnly");
    const cookie = created.setCookie!.split(";")[0];
    expect(readDevice(new Request("http://localhost/", { headers: { cookie } }))).toBe(created.id);
    const forged = cookie.replace(created.id, "x".repeat(22));
    expect(readDevice(new Request("http://localhost/", { headers: { cookie: forged } }))).toBeNull();
  });

  it("garde les réglages dans des bornes raisonnables", () => {
    setLimits({ unpaidRetentionDays: 0, maxGenerationAttempts: 999, previewsPerDeviceDay: 4 });
    expect(getLimits()).toMatchObject({ unpaidRetentionDays: 7, maxGenerationAttempts: 3, previewsPerDeviceDay: 4 });
  });
});

describe("plafond d'essais et e-mail d'échec", () => {
  it("bloque la relance par le client après le nombre d'essais prévu, mais pas celle de l'administration", async () => {
    setLimits({ maxGenerationAttempts: 2 });
    const o = await readyDraft();
    setMockSettings({ forceNextFailure: { preview_image: true, video: false } });
    await startPreview(o.fresh());
    expect((await syncOrder(o.fresh())).status).toBe("preview_failed");
    expect(toOrderView(o.fresh(), o.token).canRetry).toBe(true);
    setMockSettings({ forceNextFailure: { preview_image: true, video: false } });
    await retryGeneration(o.fresh());
    expect((await syncOrder(o.fresh())).status).toBe("preview_failed");
    expect(toOrderView(o.fresh(), o.token).canRetry).toBe(false);
    expect(await code(retryGeneration(o.fresh()))).toBe("retry_limit");
    await retryGeneration(o.fresh(), { force: true });
    expect((await syncOrder(o.fresh())).status).toBe("preview_ready");
  });

  it("envoie un seul e-mail par essai de film en échec, même si deux consultations arrivent ensemble", async () => {
    setLimits({ maxGenerationAttempts: 2 });
    const o = await withPreview();
    setMockSettings({ forceNextFailure: { preview_image: false, video: true } });
    await payForVideo(o.fresh(), o.token, { email: "client@exemple.fr", method: "card" });
    const pending = o.fresh();
    await Promise.all([syncOrder(pending), syncOrder(pending)]);
    expect(o.fresh().status).toBe("video_failed");
    expect(emails(o.id, "video_failed")).toBe(1);
    await syncOrder(o.fresh());
    expect(emails(o.id, "video_failed")).toBe(1);

    // Deuxième essai, encore en échec : un deuxième e-mail, qui ne propose plus de relancer.
    setMockSettings({ forceNextFailure: { preview_image: false, video: true } });
    await retryGeneration(o.fresh());
    await syncOrder(o.fresh());
    expect(emails(o.id, "video_failed")).toBe(2);
    const subjects = (db().prepare("SELECT subject, body FROM emails WHERE order_id = ? AND kind = 'video_failed' ORDER BY created_at").all(o.id) as { subject: string; body: string }[]);
    expect(subjects[0].body).toContain("relancer");
    expect(subjects[1].subject).toContain("besoin de notre aide");
    expect(subjects[1].body).toContain(`/commande/${o.token}`);
    expect(emails(o.id, "video_ready")).toBe(0);
  });
});

describe("suppression par le client", () => {
  it("efface toute une création non payée : fichiers, photos, aperçu, lien", async () => {
    const o = await withPreview();
    const upload = (db().prepare("SELECT file FROM photos WHERE order_id = ?").get(o.id) as { file: string }).file;
    const preview = latestJob(o.id, "preview_image")!.result_file!;
    expect(storage.exists(upload) && storage.exists(preview)).toBe(true);
    expect(erasePolicy(o.fresh())).toBe("order");

    expect(eraseCustomerData(o.fresh())).toBe("order");
    expect(getOrderByToken(o.token)).toBeUndefined();
    expect(storage.exists(upload)).toBe(false);
    expect(storage.exists(preview)).toBe(false);
    expect((db().prepare("SELECT COUNT(*) AS n FROM photos WHERE order_id = ?").get(o.id) as { n: number }).n).toBe(0);
    // La ligne de génération reste (suivi des coûts), sans fichier.
    const job = db().prepare("SELECT result_file FROM generation_jobs WHERE order_id = ?").get(o.id) as { result_file: string | null };
    expect(job.result_file).toBeNull();
  });

  it("sur un film livré, efface les photos et l'aperçu mais garde le film", async () => {
    const o = await delivered();
    expect(o.fresh().status).toBe("video_ready");
    const upload = (db().prepare("SELECT file FROM photos WHERE order_id = ?").get(o.id) as { file: string }).file;
    const preview = latestJob(o.id, "preview_image")!.result_file!;
    const film = latestJob(o.id, "video")!.result_file!;

    expect(eraseCustomerData(o.fresh())).toBe("photos");
    expect(storage.exists(upload)).toBe(false);
    expect(storage.exists(preview)).toBe(false);
    expect(storage.exists(film)).toBe(true);
    const view = toOrderView(o.fresh(), o.token);
    expect(view.status).toBe("video_ready");
    expect(view.photosDeleted).toBe(true);
    expect(view.animals.every((a) => a.photos.length === 0)).toBe(true);
    expect(view.preview?.url).toBeNull();
    expect(view.video?.url).toBeTruthy();
    expect(view.erasable).toBeNull();
    expect(await code(() => eraseCustomerData(o.fresh()))).toBe("already_erased");
  });

  it("refuse pendant une génération et pour un film payé en échec", async () => {
    setMockSettings({ imageLatencyMs: 60_000 });
    const o = await readyDraft();
    await startPreview(o.fresh());
    expect(o.fresh().status).toBe("preview_pending");
    expect(await code(() => eraseCustomerData(o.fresh()))).toBe("erase_unavailable");
    setMockSettings({ imageLatencyMs: 0 });

    const p = await withPreview();
    setMockSettings({ forceNextFailure: { preview_image: false, video: true } });
    await payForVideo(p.fresh(), p.token, { email: "client@exemple.fr", method: "card" });
    await syncOrder(p.fresh());
    expect(p.fresh().status).toBe("video_failed");
    expect(await code(() => eraseCustomerData(p.fresh()))).toBe("erase_unavailable");
  });
});

describe("ménage automatique", () => {
  it("supprime les créations non payées trop anciennes et ne touche jamais une commande payée", async () => {
    const oldDraft = await readyDraft();
    const oldPreview = await withPreview();
    const recent = await withPreview();
    const paid = await delivered();
    const upload = (db().prepare("SELECT file FROM photos WHERE order_id = ?").get(oldPreview.id) as { file: string }).file;
    const paidUpload = (db().prepare("SELECT file FROM photos WHERE order_id = ?").get(paid.id) as { file: string }).file;

    const tenDaysAgo = new Date(Date.now() - 10 * DAY).toISOString();
    for (const id of [oldDraft.id, oldPreview.id, paid.id]) db().prepare("UPDATE orders SET updated_at = ? WHERE id = ?").run(tenDaysAgo, id);

    expect(await purgeUnpaid()).toBe(2);
    expect(getOrderById(oldDraft.id)).toBeUndefined();
    expect(getOrderById(oldPreview.id)).toBeUndefined();
    expect(storage.exists(upload)).toBe(false);
    expect(getOrderById(recent.id)?.status).toBe("preview_ready");
    expect(getOrderById(paid.id)?.status).toBe("video_ready");
    expect(storage.exists(paidUpload)).toBe(true);
    // Rejouer le ménage ne casse rien.
    expect(await purgeUnpaid()).toBe(0);
  });
});

describe("compteur d'animaux (vrai chiffre)", () => {
  it("ne compte ni les simulations ni deux fois la même création, et reste masqué sous le seuil", async () => {
    const { getAnimalCount, publicAnimalCount } = await import("@/server/settings");
    const { addAnimal } = await import("@/server/orders");
    const before = getAnimalCount();

    // Aperçu simulé : rien ne bouge.
    await withPreview();
    expect(getAnimalCount()).toBe(before);

    // Aperçu issu d'une vraie génération (on marque le job comme non simulé), deux animaux, deux consultations simultanées.
    const o = await readyDraft();
    addAnimal(o.fresh(), { name: "Biscotte", species: "dog" });
    const second = toOrderView(o.fresh(), o.token).animals[1].id;
    await addPhoto(o.fresh(), second, await photo());
    await startPreview(o.fresh());
    db().prepare("UPDATE generation_jobs SET simulated = 0 WHERE order_id = ?").run(o.id);
    const pending = o.fresh();
    await Promise.all([syncOrder(pending), syncOrder(pending)]);
    expect(o.fresh().status).toBe("preview_ready");
    expect(getAnimalCount()).toBe(before + 2);
    await syncOrder(o.fresh());
    expect(getAnimalCount()).toBe(before + 2);

    // Supprimer la création ne fait pas baisser le total.
    eraseCustomerData(o.fresh());
    expect(getAnimalCount()).toBe(before + 2);

    // Affichage : masqué sous le seuil, exact au-dessus.
    setLimits({ counterMinAnimals: before + 3 });
    expect(publicAnimalCount()).toBeNull();
    setLimits({ counterMinAnimals: before + 2 });
    expect(publicAnimalCount()).toBe(before + 2);
  });
});

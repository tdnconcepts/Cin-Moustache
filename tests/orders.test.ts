import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import {
  addAnimal, addPhoto, createOrder, getOrderById, getOrderByToken, payForVideo, removeAnimal, retryGeneration,
  setAdventure, setWatermark, startPreview, syncOrder, toOrderView, buyUpgrade4k, latestJob,
} from "@/server/orders";
import { setMockSettings, setPricing } from "@/server/settings";
import { storage } from "@/server/storage";
import { getCatalog } from "@/server/templates";

async function photo(name = "photo.jpg", size = 600): Promise<File> {
  const buf = await sharp({ create: { width: size, height: size, channels: 3, background: "#e8893c" } }).jpeg().toBuffer();
  return new File([new Uint8Array(buf)], name, { type: "image/jpeg" });
}

const code = async (p: Promise<unknown> | (() => unknown)) => {
  try {
    await (typeof p === "function" ? p() : p);
  } catch (e) {
    return e instanceof AppError ? e.code : `autre:${e}`;
  }
  return "aucune erreur";
};

const template = (slug: string) => getCatalog("fr").templates.find((t) => t.slug === slug)!;

async function readyDraft(slug = "roi-des-pistes") {
  const { order, token } = createOrder("fr");
  const view = toOrderView(order, token);
  await addPhoto(order, view.animals[0].id, await photo());
  setAdventure(order, { templateId: template(slug).id });
  return { id: order.id, token, fresh: () => getOrderById(order.id)! };
}

describe("catalogue", () => {
  it("est rempli au premier démarrage avec 15 aventures + l'aventure sur mesure", () => {
    const catalog = getCatalog("fr");
    expect(catalog.templates).toHaveLength(16);
    expect(catalog.templates.filter((t) => t.custom)).toHaveLength(1);
    expect(catalog.categories.length).toBeGreaterThanOrEqual(5);
  });
});

describe("accès invité", () => {
  it("ne stocke que l'empreinte du jeton et refuse les jetons inconnus", () => {
    const { order, token } = createOrder();
    const row = db().prepare("SELECT token_hash FROM orders WHERE id = ?").get(order.id) as { token_hash: string };
    expect(row.token_hash).not.toContain(token);
    expect(getOrderByToken(token)?.id).toBe(order.id);
    expect(getOrderByToken(token.slice(0, -1) + "x")).toBeUndefined();
    expect(getOrderByToken("../../etc/passwd")).toBeUndefined();
  });
});

describe("photos", () => {
  it("ré-encode l'image, la range dans le stockage privé et applique les limites", async () => {
    const { order, token } = createOrder();
    const animalId = toOrderView(order, token).animals[0].id;
    await addPhoto(order, animalId, await photo());
    const row = db().prepare("SELECT file FROM photos WHERE order_id = ?").get(order.id) as { file: string };
    expect(row.file).toMatch(/^private\/uploads\/.+\.jpg$/);
    expect(storage.exists(row.file)).toBe(true);

    expect(await code(addPhoto(order, animalId, new File(["pas une image"], "x.jpg", { type: "image/jpeg" })))).toBe("photo_invalid");
    expect(await code(addPhoto(order, animalId, await photo("mini.jpg", 50)))).toBe("photo_too_small");
    for (let i = 0; i < 5; i++) await addPhoto(order, animalId, await photo());
    expect(await code(addPhoto(order, animalId, await photo()))).toBe("too_many_photos");
  });

  it("limite à trois animaux et garde toujours un animal", async () => {
    const { order, token } = createOrder();
    addAnimal(order, { species: "dog", name: "<b>Rex</b>" });
    addAnimal(order, { species: "licorne" });
    expect(await code(() => addAnimal(order, {}))).toBe("too_many_animals");
    const animals = toOrderView(order, token).animals;
    expect(animals[1].name).toBe("bRex/b"); // chevrons retirés
    expect(animals[2].species).toBe("cat"); // espèce inconnue -> valeur par défaut
    removeAnimal(order, animals[2].id);
    removeAnimal(order, animals[1].id);
    expect(await code(() => removeAnimal(order, animals[0].id))).toBe("last_animal");
  });
});

describe("parcours complet (simulation instantanée)", () => {
  it("refuse l'aperçu tant que la commande est incomplète ou l'aventure incompatible", async () => {
    const { order, token } = createOrder();
    expect(await code(startPreview(order))).toBe("photos_required");
    const view = toOrderView(order, token);
    await addPhoto(order, view.animals[0].id, await photo());
    expect(await code(startPreview(getOrderById(order.id)!))).toBe("adventure_required");

    // DJ superstar est prévu pour un seul animal.
    addAnimal(order, { species: "dog" });
    const second = toOrderView(order, token).animals[1].id;
    await addPhoto(order, second, await photo());
    setAdventure(order, { templateId: template("dj-superstar").id });
    expect(await code(startPreview(getOrderById(order.id)!))).toBe("adventure_incompatible");

    setAdventure(order, { templateId: template("sur-mesure").id, customPrompt: "court" });
    expect(await code(startPreview(getOrderById(order.id)!))).toBe("custom_prompt_required");
  });

  it("aperçu gratuit → paiement → film → e-mails, avec résultats marqués comme simulés", async () => {
    const o = await readyDraft();
    await startPreview(o.fresh());
    expect(o.fresh().status).toBe("preview_pending");
    // Une fois l'aperçu lancé, la commande est verrouillée.
    expect(await code(() => addAnimal(o.fresh(), {}))).toBe("order_locked");

    let order = await syncOrder(o.fresh());
    expect(order.status).toBe("preview_ready");
    let view = toOrderView(order, o.token);
    expect(view.preview).toMatchObject({ status: "completed", simulated: true });
    expect(storage.exists(latestJob(o.id, "preview_image")!.result_file!)).toBe(true);

    expect(await code(payForVideo(order, o.token, { email: "pas-un-email", method: "card" }))).toBe("email_invalid");
    expect(await code(payForVideo(order, o.token, { email: "a@b.fr", method: "bitcoin" }))).toBe("payment_method_invalid");
    expect(await code(payForVideo(order, o.token, { email: "a@b.fr", method: "card", simulateDecline: true }))).toBe("payment_declined");
    expect(o.fresh().status).toBe("preview_ready");
    expect(o.fresh().paid_at).toBeNull();

    await payForVideo(o.fresh(), o.token, { email: "Client@Exemple.fr", method: "apple_pay", upgrade4k: true });
    expect(o.fresh().status).toBe("video_pending");
    order = await syncOrder(o.fresh());
    expect(order.status).toBe("video_ready");
    await syncOrder(order); // une seconde synchronisation ne renvoie pas d'e-mail

    view = toOrderView(order, o.token);
    expect(view.paid).toBe(true);
    expect(view.email).toBe("client@exemple.fr");
    expect(view.options).toEqual({ watermark: true, upgrade4k: true });
    expect(view.video).toMatchObject({ status: "completed", simulated: true });
    expect(view.shareUrl).toMatch(/\/film\/[\w-]+$/);
    expect(view.shareUrl).not.toContain(o.token);

    const payments = db().prepare("SELECT status, amount_cents, is_test FROM payments WHERE order_id = ? ORDER BY created_at").all(o.id);
    expect(payments).toEqual([
      { status: "declined", amount_cents: 990, is_test: 1 },
      { status: "succeeded", amount_cents: 990 + 490, is_test: 1 },
    ]);
    const emails = db().prepare("SELECT kind, body FROM emails WHERE order_id = ? ORDER BY created_at").all(o.id) as { kind: string; body: string }[];
    expect(emails.map((e) => e.kind)).toEqual(["order_confirmation", "video_ready"]);
    for (const mail of emails) expect(mail.body).toContain(`/commande/${o.token}`);

    setWatermark(order, false);
    expect(o.fresh().watermark).toBe(0);
    expect(await code(buyUpgrade4k(o.fresh(), { method: "card" }))).toBe("already_upgraded");
  });

  it("échec de génération puis relance, sans nouveau paiement pour le film", async () => {
    const o = await readyDraft("mission-espace");
    setMockSettings({ forceNextFailure: { preview_image: true, video: false } });
    await startPreview(o.fresh());
    expect((await syncOrder(o.fresh())).status).toBe("preview_failed");
    await retryGeneration(o.fresh());
    expect((await syncOrder(o.fresh())).status).toBe("preview_ready"); // l'échec forcé s'est désarmé
    expect(latestJob(o.id, "preview_image")!.attempt).toBe(2);

    setMockSettings({ forceNextFailure: { preview_image: false, video: true } });
    await payForVideo(o.fresh(), o.token, { email: "a@b.fr", method: "card" });
    expect((await syncOrder(o.fresh())).status).toBe("video_failed");
    await retryGeneration(o.fresh());
    expect((await syncOrder(o.fresh())).status).toBe("video_ready");
    const paid = db().prepare("SELECT COUNT(*) AS n FROM payments WHERE order_id = ? AND status = 'succeeded'").get(o.id) as { n: number };
    expect(paid.n).toBe(1);
    expect(await code(retryGeneration(o.fresh()))).toBe("nothing_to_retry");
  });

  it("applique les tarifs configurés dans l'administration", async () => {
    setPricing({ videoCents: 1290, upgrade4kCents: 300 });
    const o = await readyDraft();
    await startPreview(o.fresh());
    await syncOrder(o.fresh());
    await payForVideo(o.fresh(), o.token, { email: "a@b.fr", method: "google_pay" });
    const row = db().prepare("SELECT amount_cents FROM payments WHERE order_id = ?").get(o.id) as { amount_cents: number };
    expect(row.amount_cents).toBe(1290);
    await syncOrder(o.fresh());
    await buyUpgrade4k(o.fresh(), { method: "card" });
    expect(o.fresh().upgrade_4k).toBe(1);
  });
});

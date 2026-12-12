import "server-only";
import { revalidateTag } from "next/cache";
import sharp from "sharp";
import { audit } from "../auth";
import { createTestJob, listEmails, listJobs, listOrders, orderDetail, stats, syncAllPending } from "../admin";
import { db, newId } from "../db";
import { AppError, json } from "../errors";
import { resetLimits } from "../limits";
import { getOrderById, getPhoto, purgeUnpaid, retryGeneration } from "../orders";
import { getAnimalCount, getCategories, getLimits, getMockSettings, getPricing, setCategories, setLimits, setMockSettings, setPricing } from "../settings";
import { serveFile, storage } from "../storage";
import { deleteTemplate, listTemplateRows, saveTemplate, toAdminTemplate } from "../templates";
import type { AdminHandler } from "./context";

/**
 * Routes historiques de l'administration (vue d'ensemble, commandes, générations, aventures, médias, réglages,
 * maintenance, e-mails). Formats de réponse inchangés : le site, les tests et les autres sections s'en servent.
 */
export const refreshCatalog = () => revalidateTag("catalog", { expire: 0 });

const settingsPayload = () => ({ pricing: getPricing(), mock: getMockSettings(), categories: getCategories(), limits: getLimits(), animalCount: getAnimalCount() });

export const handle: AdminHandler = async ({ method, path, url, request, body, actor }) => {
  const [a, b, c, d] = path;

  if (a === "overview" && method === "GET") {
    await syncAllPending();
    return json({ stats: stats(), failures: listJobs({ failedOnly: true }).slice(0, 10) });
  }

  if (a === "orders") {
    if (!b && method === "GET") {
      await syncAllPending();
      return json({ orders: listOrders(url.searchParams.get("status") ?? undefined) });
    }
    if (b && !c && method === "GET") return json(orderDetail(b));
    if (b && c === "retry" && method === "POST") {
      const order = getOrderById(b);
      if (!order) throw new AppError("not_found", 404);
      await retryGeneration(order, { force: true }); // l'administration n'est pas soumise au plafond d'essais
      audit(actor, "order.retry", `Génération relancée (${order.ref})`, "order", b);
      return json(orderDetail(b));
    }
    if (b && c === "photos" && d && method === "GET") {
      const order = getOrderById(b);
      const photo = order ? getPhoto(order, d) : undefined;
      return photo ? serveFile(photo.file, request) : new Response("Not found", { status: 404 });
    }
  }

  if (a === "jobs") {
    if (!b && method === "GET") {
      await syncAllPending();
      return json({ jobs: listJobs({ failedOnly: url.searchParams.has("failed") }) });
    }
    if (b && c === "result" && method === "GET") {
      const job = db().prepare("SELECT result_file FROM generation_jobs WHERE id = ?").get(b) as { result_file: string | null } | undefined;
      return job?.result_file ? serveFile(job.result_file, request) : new Response("Not found", { status: 404 });
    }
    if (b === "test" && method === "POST") {
      const input = await body();
      const kind = input.kind === "video" ? "video" : "preview_image";
      await createTestJob(kind, String(input.templateSlug ?? "sur-mesure"));
      audit(actor, "job.test", `Génération de test (${kind === "video" ? "film" : "aperçu"})`, "template", String(input.templateSlug ?? ""));
      return json({ ok: true });
    }
  }

  if (a === "templates") {
    if (!b && method === "GET") return json({ templates: listTemplateRows().map(toAdminTemplate), categories: getCategories() });
    if (!b && method === "POST") {
      const saved = saveTemplate(null, await body());
      refreshCatalog();
      audit(actor, "template.create", `Aventure créée : ${saved.slug}`, "template", saved.id);
      return json({ template: toAdminTemplate(saved) }, 201);
    }
    if (b && !c && method === "PUT") {
      const saved = saveTemplate(b, await body());
      refreshCatalog();
      audit(actor, "template.update", `Aventure modifiée : ${saved.slug}`, "template", b);
      return json({ template: toAdminTemplate(saved) });
    }
    if (b && !c && method === "DELETE") {
      deleteTemplate(b);
      refreshCatalog();
      audit(actor, "template.delete", "Aventure supprimée", "template", b);
      return json({ ok: true });
    }
  }

  // Médias du catalogue (affiche ou clip d'aperçu) envoyés depuis l'administration.
  if (a === "media" && method === "POST") {
    const file = (await request.formData().catch(() => null))?.get("file");
    if (!(file instanceof File) || file.size === 0) throw new AppError("media_invalid");
    if (file.size > 60 * 1024 * 1024) throw new AppError("media_too_large", 413);
    const input = Buffer.from(await file.arrayBuffer());
    const id = newId();
    if (file.type.startsWith("image/")) {
      // Les images sont ré-encodées (comme les photos des clients) et ramenées au format d'affiche.
      const out = await sharp(input).rotate().resize(1080, 1920, { fit: "cover" }).webp({ quality: 86 }).toBuffer().catch(() => null);
      if (!out) throw new AppError("media_invalid");
      storage.write(`private/media/${id}.webp`, out);
      return json({ url: `/api/media/${id}.webp` }, 201);
    }
    // Vidéos : MP4 uniquement, vérifié par la signature du fichier (« ftyp »), pas seulement par son nom.
    if (file.type === "video/mp4" && input.subarray(4, 8).toString("latin1") === "ftyp") {
      storage.write(`private/media/${id}.mp4`, input);
      return json({ url: `/api/media/${id}.mp4` }, 201);
    }
    throw new AppError("media_invalid");
  }

  if (a === "settings" && !b) {
    if (method === "GET") return json(settingsPayload());
    if (method === "PUT") {
      const input = await body();
      if (input.pricing) setPricing(input.pricing as never);
      if (input.mock) setMockSettings(input.mock as never);
      if (input.limits) setLimits(input.limits as never);
      if (Array.isArray(input.categories)) {
        setCategories(
          (input.categories as { id?: unknown; labels?: Record<string, unknown> }[])
            .map((cat) => ({ id: String(cat.id ?? "").trim().toLowerCase().replace(/[^a-z0-9-]/g, ""), labels: { fr: String(cat.labels?.fr ?? "").trim().slice(0, 40) } }))
            .filter((cat) => cat.id && cat.labels.fr)
        );
      }
      refreshCatalog();
      audit(actor, "settings.update", `Réglages modifiés : ${Object.keys(input).join(", ")}`, "settings", null, input);
      return json(settingsPayload());
    }
  }

  if (a === "maintenance" && method === "POST") {
    if (b === "reset-limits") {
      resetLimits();
      audit(actor, "maintenance.reset_limits", "Compteurs anti-abus remis à zéro");
      return json({ ok: true });
    }
    if (b === "purge") {
      const removed = await purgeUnpaid();
      audit(actor, "maintenance.purge", `Ménage : ${removed} création(s) non payée(s) supprimée(s)`);
      return json({ removed });
    }
  }

  if (a === "emails" && method === "GET") return json({ emails: listEmails() });

  return null;
};

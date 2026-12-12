import {
  addAnimal,
  addPhoto,
  buyUpgrade4k,
  eraseCustomerData,
  exclusive,
  getPhoto,
  latestJob,
  payForVideo,
  removeAnimal,
  removePhoto,
  requireOrder,
  retryGeneration,
  setAdventure,
  setWatermark,
  startPreview,
  syncOrder,
  toOrderView,
  updateAnimal,
  getOrderById,
  type OrderRow,
} from "@/server/orders";
import { AppError, handle, json } from "@/server/errors";
import { db } from "@/server/db";
import { isLocalRequest } from "@/server/auth";
import { env } from "@/server/env";
import { check, clientAddress, hit, previewRules, readDevice, record, uploadRules } from "@/server/limits";
import { LIMITS } from "@/lib/types";
import { resolveEmailProvider } from "@/server/providers/email";
import { serveFile } from "@/server/storage";

/**
 * API d'une commande invitée. Le jeton présent dans l'URL fait office de clé d'accès.
 *
 *   GET    /api/orders/:token                         état complet (met à jour l'avancement au passage)
 *   POST   /api/orders/:token/animals                 ajouter un animal
 *   PATCH  /api/orders/:token/animals/:id             renommer / changer d'espèce
 *   DELETE /api/orders/:token/animals/:id             retirer un animal
 *   POST   /api/orders/:token/animals/:id/photos      envoyer une photo (multipart, champ "file")
 *   GET    /api/orders/:token/photos/:id              afficher une photo privée
 *   DELETE /api/orders/:token/photos/:id              supprimer une photo
 *   PUT    /api/orders/:token/adventure               choisir l'aventure
 *   POST   /api/orders/:token/preview                 lancer l'aperçu gratuit
 *   GET    /api/orders/:token/preview                 image d'aperçu
 *   POST   /api/orders/:token/retry                   relancer une génération en échec
 *   POST   /api/orders/:token/pay                     payer le film
 *   POST   /api/orders/:token/upgrade                 acheter l'option 4K après coup
 *   POST   /api/orders/:token/options                 filigrane oui/non
 *   GET    /api/orders/:token/video[?download=1]      film (lecture en continu ou téléchargement)
 *   POST   /api/orders/:token/erase                   supprimer ses données (toute la création, ou les photos d'un film livré)
 *   GET    /api/orders/:token/emails                  e-mails simulés de la commande (mode simulation uniquement)
 */

type Ctx = { params: Promise<{ token: string; path?: string[] }> };

async function route(request: Request, ctx: Ctx): Promise<Response> {
  const { token, path = [] } = await ctx.params;
  const method = request.method;
  const order = requireOrder(token);
  const [a, b, c] = path;
  const fresh = () => json({ order: toOrderView(getOrderById(order.id)!, token) });
  // Relue à l'intérieur du verrou : l'état a pu changer pendant l'attente.
  const latest = () => getOrderById(order.id)!;
  const body = async () => ((await request.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;

  if (path.length === 0 && method === "GET") {
    const synced = await syncOrder(order);
    return json({ order: toOrderView(synced, token) });
  }

  if (a === "animals") {
    if (!b && method === "POST") return addAnimal(order, await body()), fresh();
    if (b && !c && method === "PATCH") return updateAnimal(order, b, await body()), fresh();
    if (b && !c && method === "DELETE") return removeAnimal(order, b), fresh();
    if (b && c === "photos" && method === "POST") {
      hit(uploadRules(clientAddress(request)));
      // Refus avant lecture du corps : inutile de charger en mémoire un envoi manifestement trop gros.
      if (Number(request.headers.get("content-length") ?? 0) > LIMITS.maxPhotoBytes + 1024 * 1024) throw new AppError("photo_too_large", 413);
      const form = await request.formData().catch(() => null);
      const file = form?.get("file");
      if (!(file instanceof File)) throw new AppError("photo_invalid");
      await addPhoto(order, b, file);
      return fresh();
    }
  }

  if (a === "photos" && b) {
    if (method === "GET") {
      const photo = getPhoto(order, b);
      return photo ? serveFile(photo.file, request, { cache: "private, max-age=3600" }) : new Response("Not found", { status: 404 });
    }
    if (method === "DELETE") return removePhoto(order, b), fresh();
  }

  if (a === "adventure" && method === "PUT") return setAdventure(order, await body()), fresh();

  if (a === "preview") {
    if (method === "POST") {
      // On vérifie le plafond avant, on ne compte qu'un aperçu réellement lancé.
      const rules = previewRules(clientAddress(request), readDevice(request));
      await exclusive(order.id, async () => {
        check(rules);
        await startPreview(latest());
        record(rules);
      });
      return fresh();
    }
    if (method === "GET") return serveResult(order, "preview_image", request);
  }

  if (a === "retry" && method === "POST") return await exclusive(order.id, () => retryGeneration(latest())), fresh();
  if (a === "pay" && method === "POST") {
    const input = await body();
    // Vrai film (fournisseur payant) seulement depuis ce PC, sauf PAID_GENERATION_SCOPE=all : jamais décidé par le corps de la requête.
    const realGeneration = env.paidGenerationScope === "all" || isLocalRequest(request.headers);
    return await exclusive(order.id, () => payForVideo(latest(), token, input, { realGeneration })), fresh();
  }
  if (a === "upgrade" && method === "POST") {
    const input = await body();
    return await exclusive(order.id, () => buyUpgrade4k(latest(), input)), fresh();
  }
  if (a === "options" && method === "POST") return setWatermark(order, Boolean((await body()).watermark)), fresh();

  if (a === "video" && method === "GET") {
    if (order.status !== "video_ready") return new Response("Not found", { status: 404 });
    const download = new URL(request.url).searchParams.has("download");
    const suffix = [order.upgrade_4k ? "4k" : "", order.watermark ? "" : "sans-filigrane"].filter(Boolean).join("-");
    return serveResult(order, "video", request, download ? `mypetmovie-${order.ref.toLowerCase()}${suffix ? "-" + suffix : ""}.mp4` : undefined);
  }

  if (a === "erase" && method === "POST") {
    const erased = await exclusive(order.id, async () => eraseCustomerData(latest()));
    return erased === "order" ? json({ deleted: true }) : fresh();
  }

  if (a === "emails" && method === "GET") {
    // Uniquement en simulation : permet d'afficher au testeur l'e-mail « envoyé ».
    if (!resolveEmailProvider().simulated) return json({ emails: [] });
    const emails = db()
      .prepare("SELECT kind, to_email AS toEmail, subject, body, link, created_at AS createdAt FROM emails WHERE order_id = ? ORDER BY created_at")
      .all(order.id);
    return json({ emails });
  }

  throw new AppError("not_found", 404);
}

function serveResult(order: OrderRow, kind: "preview_image" | "video", request: Request, downloadName?: string): Response {
  const job = latestJob(order.id, kind);
  if (!job || job.status !== "completed" || !job.result_file) return new Response("Not found", { status: 404 });
  return serveFile(job.result_file, request, { downloadName, cache: "private, max-age=600" });
}

const entry = (request: Request, ctx: Ctx) => handle(() => route(request, ctx));
export { entry as GET, entry as POST, entry as PUT, entry as PATCH, entry as DELETE };

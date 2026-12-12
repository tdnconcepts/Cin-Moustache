import { createOrder, maybePurge, toOrderView } from "@/server/orders";
import { handle, json } from "@/server/errors";
import { clientAddress, ensureDevice, hit, orderRules } from "@/server/limits";

/** Crée une commande invitée (brouillon) et renvoie son jeton d'accès. */
export async function POST(request: Request) {
  return handle(async () => {
    hit(orderRules(clientAddress(request)));
    await maybePurge();
    const body = (await request.json().catch(() => ({}))) as { locale?: string };
    const { order, token } = createOrder(body.locale);
    const response = json({ token, order: toOrderView(order, token) }, 201);
    // Identifiant d'appareil : sert uniquement à plafonner les aperçus gratuits.
    const device = ensureDevice(request);
    if (device.setCookie) response.headers.append("Set-Cookie", device.setCookie);
    return response;
  });
}

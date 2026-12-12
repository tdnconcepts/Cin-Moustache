import { getCatalog } from "@/server/templates";
import { getPricing } from "@/server/settings";
import { json } from "@/server/errors";
import { resolveLocale } from "@/i18n";

/** Catalogue public des aventures publiées + tarifs en vigueur. Toujours lu à la demande. */
export async function GET(request: Request) {
  const locale = resolveLocale(new URL(request.url).searchParams.get("locale"));
  return json({ catalog: getCatalog(locale), pricing: getPricing() });
}

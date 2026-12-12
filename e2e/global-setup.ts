import type { FullConfig } from "@playwright/test";

/**
 * Avant chaque série de tests : remet à zéro les compteurs anti-abus, pour que des séries répétées
 * (toutes depuis la même adresse) ne butent pas sur le plafond d'aperçus gratuits.
 * Passe par l'administration, comme le ferait le propriétaire ; il n'existe aucun contournement des limites.
 */
export default async function globalSetup(config: FullConfig) {
  const base = config.projects[0].use.baseURL ?? "http://localhost:3000";
  const login = await fetch(`${base}/api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: process.env.ADMIN_PASSWORD ?? "mypetmovie-dev" }),
  });
  if (!login.ok) throw new Error(`Connexion à l'administration impossible (${login.status})`);
  const cookie = (login.headers.get("set-cookie") ?? "").split(";")[0];
  const reset = await fetch(`${base}/api/admin/maintenance/reset-limits`, { method: "POST", headers: { cookie } });
  if (!reset.ok) throw new Error(`Remise à zéro des compteurs impossible (${reset.status})`);
}

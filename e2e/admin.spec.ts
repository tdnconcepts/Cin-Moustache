import { expect, test } from "@playwright/test";
import path from "node:path";

const PASSWORD = process.env.ADMIN_PASSWORD ?? "mypetmovie-dev";

test("administration : accès protégé, aventures, prix et simulation", async ({ page, request }, info) => {
  test.skip(info.project.name !== "ordinateur", "L'administration est testée une seule fois, sur ordinateur.");

  // Sans connexion, l'API d'administration refuse tout.
  expect((await request.get("/api/admin/overview")).status()).toBe(401);
  expect((await request.get("/api/admin/orders")).status()).toBe(401);

  await page.goto("/admin");
  await page.getByLabel("Mot de passe").fill("mauvais-mot-de-passe");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.locator("p[role=alert]")).toContainText("incorrect");
  await page.getByLabel("Mot de passe").fill(PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("heading", { name: "Vue d'ensemble" })).toBeVisible();
  await expect(page.getByText("Tout est simulé")).toBeVisible();
  await page.screenshot({ path: path.join("e2e", ".screens", "admin-1-vue-ensemble.png"), fullPage: true });

  // Créer une aventure en brouillon : elle n'apparaît pas sur le site tant qu'elle n'est pas publiée.
  const slug = `test-e2e-${Date.now()}`;
  await page.getByRole("button", { name: "Aventures" }).click();
  await page.getByRole("button", { name: "Nouvelle aventure" }).click();
  await page.getByRole("textbox", { name: "Titre", exact: true }).fill("Aventure de test");
  await page.getByLabel(/^Accroche/).fill("Créée par le test automatique.");
  await page.getByLabel("Identifiant (slug)").fill(slug);
  await page.getByLabel("Affiche (image 9:16)").fill("/media/templates/sur-mesure/poster.webp");
  await page.screenshot({ path: path.join("e2e", ".screens", "admin-2-aventure.png"), fullPage: true });
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByText(slug)).toBeVisible();
  const slugs = async () => ((await (await request.get("/api/catalog")).json()).catalog.templates as { slug: string }[]).map((t) => t.slug);
  expect(await slugs()).not.toContain(slug);

  // Publier : elle rejoint le catalogue public, sans toucher au code.
  await page.getByRole("row", { name: /Aventure de test/ }).getByRole("button", { name: "Modifier" }).click();
  await page.getByRole("button", { name: "Enregistrer et publier" }).click();
  await expect(page.getByRole("row", { name: /Aventure de test/ })).toContainText("Publiée");
  expect(await slugs()).toContain(slug);

  // Nettoyage : suppression.
  await page.getByRole("row", { name: /Aventure de test/ }).getByRole("button", { name: "Modifier" }).click();
  await page.getByRole("button", { name: "Supprimer" }).click();
  await expect(page.getByRole("heading", { name: "Aventures" })).toBeVisible();
  expect(await slugs()).not.toContain(slug);

  // Prix configurables.
  await page.getByRole("button", { name: "Prix & simulation" }).click();
  const film = page.getByLabel("Film (en €)");
  const before = await film.inputValue();
  await film.fill("12.5");
  await page.getByRole("button", { name: "Enregistrer les tarifs" }).click();
  await expect(page.getByText("Tarifs enregistrés.")).toBeVisible();
  expect((await (await request.get("/api/catalog")).json()).pricing.videoCents).toBe(1250);
  await film.fill(before);
  await page.getByRole("button", { name: "Enregistrer les tarifs" }).click();
  await expect(page.getByText("Tarifs enregistrés.")).toBeVisible();

  // Simulation : forcer un échec puis lancer un job de test.
  await page.getByLabel("Prochain aperçu").check();
  await page.getByRole("button", { name: "Enregistrer la simulation" }).click();
  await expect(page.getByText("Réglages de simulation enregistrés.")).toBeVisible();
  await page.screenshot({ path: path.join("e2e", ".screens", "admin-3-reglages.png"), fullPage: true });
  await page.getByRole("button", { name: "Tester un aperçu" }).click();
  await page.getByRole("button", { name: "Générations" }).click();
  await expect(page.getByRole("row", { name: /Test/ }).first()).toContainText("Échec", { timeout: 30_000 });
  await page.screenshot({ path: path.join("e2e", ".screens", "admin-4-generations.png"), fullPage: true });

  await page.getByRole("button", { name: "Commandes" }).click();
  await expect(page.getByRole("heading", { name: "Commandes" })).toBeVisible();
  await page.screenshot({ path: path.join("e2e", ".screens", "admin-5-commandes.png"), fullPage: true });

  await page.getByRole("button", { name: "Se déconnecter" }).click();
  await expect(page.getByLabel("Mot de passe")).toBeVisible();
});

test("un changement de prix dans l'administration est visible aussitôt sur la page d'accueil", async ({ page, request }, info) => {
  test.skip(info.project.name !== "ordinateur", "Testé une seule fois, sur ordinateur.");
  await request.post("/api/admin/login", { data: { password: PASSWORD } });
  const before = (await (await request.get("/api/admin/settings")).json()).pricing;
  try {
    await request.put("/api/admin/settings", { data: { pricing: { videoCents: 1337 } } });
    await page.goto("/");
    await expect(page.getByText("13,37 €").first()).toBeVisible();
  } finally {
    await request.put("/api/admin/settings", { data: { pricing: { videoCents: before.videoCents } } });
  }
  await page.goto("/");
  await expect(page.getByText("13,37 €")).toHaveCount(0);
});

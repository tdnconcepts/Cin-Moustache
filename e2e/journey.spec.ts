import { expect, test } from "@playwright/test";
import path from "node:path";
import { fixture, presentAnimal } from "./helpers";

const shots = (name: string, project: string) => path.join("e2e", ".screens", `${project}-${name}.png`);

test("parcours complet : photos → aventure → aperçu gratuit → paiement fictif → film", async ({ page, request }, info) => {
  const shot = (name: string) => page.screenshot({ path: shots(name, info.project.name), fullPage: true });

  // Accueil
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("La star de son propre film");
  await page.getByRole("link", { name: "Créer le film de mon animal" }).first().click();

  // Étape 1 : un écran pour présenter l'animal, un écran pour ses photos
  await expect(page.getByRole("heading", { name: "Qui est la vedette ?" })).toBeVisible();
  await shot("1a-presentation");
  await presentAnimal(page, "Caramel");
  await expect(page.getByRole("button", { name: "Continuer" })).toBeDisabled(); // pas encore de photo
  await page.getByTestId("animal-0-file").setInputFiles([fixture("caramel-1.jpg"), fixture("caramel-2.jpg")]);
  await expect(page.getByText("2 sur 6 photos")).toBeVisible({ timeout: 20_000 });

  // Un fichier qui n'est pas une image est refusé proprement.
  await page.getByTestId("animal-0-file").setInputFiles(fixture("pas-une-image.jpg"));
  await expect(page.locator("p[role=alert]")).toContainText("n'a pas pu être lue");

  // Deuxième animal : « Retour » annule un ajout fait par erreur, puis on l'ajoute pour de bon
  await page.getByRole("button", { name: /Ajouter un autre animal/ }).click();
  await expect(page.getByRole("heading", { name: "Qui l'accompagne ?" })).toBeVisible();
  await page.getByRole("button", { name: "Retour" }).click();
  await expect(page.getByRole("heading", { name: "Les photos de Caramel" })).toBeVisible();
  await expect(page.getByText("2 sur 6 photos")).toBeVisible();
  await page.getByRole("button", { name: /Ajouter un autre animal/ }).click();
  await presentAnimal(page, "Biscotte", "Chien");
  await page.getByTestId("animal-1-file").setInputFiles(fixture("biscotte-1.jpg"));
  await expect(page.getByRole("img", { name: "Photo 1 de Biscotte" })).toBeVisible({ timeout: 20_000 });
  await shot("1-animaux");
  await page.getByRole("button", { name: "Continuer" }).click();

  // Étape 2 : aventure (les aventures prévues pour un seul animal sont masquées)
  await expect(page.getByRole("heading", { name: /Quelle aventure pour Caramel et Biscotte/ })).toBeVisible();
  await expect(page.getByRole("radio", { name: /DJ superstar/ })).toHaveCount(0);
  await page.getByRole("radio", { name: /Les agents secrets/ }).click();
  await shot("2-aventure");
  await page.getByRole("button", { name: "Voir mon aperçu gratuit" }).click();

  // Étape 3 : génération simulée puis aperçu
  await expect(page.getByRole("heading", { name: "Votre aperçu se prépare…" })).toBeVisible();
  await shot("3-apercu-en-cours");
  await expect(page.getByRole("heading", { name: /Caramel et Biscotte dans/ })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Mode simulation")).toBeVisible();
  await shot("4-apercu-pret");
  await page.getByRole("link", { name: /Donner vie à mon film/ }).click();

  // Paiement fictif : d'abord un refus simulé, puis un paiement accepté avec l'option 4K
  await expect(page.getByRole("heading", { name: /Plus qu'une étape/ })).toBeVisible();
  await page.getByLabel("Votre adresse e-mail").fill("test@exemple.fr");
  await page.getByLabel(/Simuler un paiement refusé/).check();
  await page.getByRole("button", { name: /^Payer/ }).click();
  await expect(page.locator("p[role=alert]")).toContainText("refusé");
  await page.getByLabel(/Simuler un paiement refusé/).uncheck();
  await shot("5-paiement");
  await page.getByRole("button", { name: /^Payer/ }).click();

  // Génération vidéo simulée + e-mail simulé avec lien sécurisé
  await expect(page.getByRole("heading", { name: "Moteur… Action !" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Vous pouvez fermer cette page")).toBeVisible();
  await shot("6-film-en-cours");

  // « Fermer le site et revenir plus tard » : on recharge simplement le lien sécurisé.
  const orderUrl = page.url();
  await page.goto("/");
  await page.goto(orderUrl);

  await expect(page.getByRole("heading", { name: /Le film de Caramel et Biscotte est prêt/ })).toBeVisible({ timeout: 90_000 });
  await expect(page.locator("video")).toHaveAttribute("src", /\/video/);
  await shot("7-film-pret");

  // Options : filigrane gratuit, 4K
  await page.getByRole("button", { name: "Retirer le filigrane" }).click();
  await expect(page.getByRole("button", { name: "Filigrane retiré" })).toBeVisible();
  await page.getByRole("button", { name: /Passer en 4K/ }).click();
  await page.getByRole("button", { name: "Carte bancaire" }).click();
  await expect(page.getByText("Version 4K activée")).toBeVisible({ timeout: 15_000 });

  // Téléchargement
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Télécharger le film" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^mypetmovie-mpm-.*4k.*\.mp4$/);

  // Suppression des photos : le film reste, les photos ne sont plus servies.
  const token = orderUrl.split("/commande/")[1];
  const before = await (await request.get(`/api/orders/${token}`)).json();
  const photoUrl: string = before.order.animals[0].photos[0].url;
  expect((await request.get(photoUrl)).status()).toBe(200);
  await page.getByRole("button", { name: "Supprimer mes photos" }).click();
  await expect(page.getByRole("heading", { name: "Supprimer vos photos ?" })).toBeVisible();
  await page.getByRole("button", { name: "Oui, supprimer" }).click();
  await expect(page.getByText("Vos photos ont été supprimées. Votre film reste disponible ici.")).toBeVisible();
  expect((await request.get(photoUrl)).status()).toBe(404);
  expect((await request.get(`/api/orders/${token}/preview`)).status()).toBe(404);
  await expect(page.locator("video")).toHaveAttribute("src", /\/video/);
  await shot("7b-photos-supprimees");

  // Le lien de partage public ne montre que le film.
  const whatsapp = await page.getByRole("link", { name: "WhatsApp" }).getAttribute("href");
  const shareUrl = decodeURIComponent(whatsapp!).match(/https?:\/\/\S+\/film\/[\w-]+/)![0];
  await page.goto(new URL(shareUrl).pathname);
  await expect(page.locator("video")).toBeVisible();
  await expect(page.getByRole("link", { name: "Créer le film de mon animal" }).first()).toBeVisible();
  await shot("8-partage");
});

test("un lien de commande inconnu n'expose rien", async ({ page, request }) => {
  await page.goto("/commande/ceci-n-est-pas-un-vrai-jeton-0000");
  await expect(page.getByRole("heading", { name: /ne correspond à aucun film/ })).toBeVisible();
  const res = await request.get("/api/orders/ceci-n-est-pas-un-vrai-jeton-0000/photos/abc");
  expect(res.status()).toBe(404);
});

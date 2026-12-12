import { expect, test, type APIRequestContext } from "@playwright/test";
import { addFirstAnimal } from "./helpers";
import path from "node:path";

const PASSWORD = process.env.ADMIN_PASSWORD ?? "mypetmovie-dev";

/** Arme « la prochaine génération échoue » via l'API d'administration. */
async function forceFailure(request: APIRequestContext, kind: "preview_image" | "video") {
  await request.post("/api/admin/login", { data: { password: PASSWORD } });
  const res = await request.put("/api/admin/settings", {
    data: { mock: { forceNextFailure: { preview_image: kind === "preview_image", video: kind === "video" } } },
  });
  expect(res.ok()).toBeTruthy();
}

test("aventure sur mesure, échecs de génération et relances", async ({ page, request }, info) => {
  const shot = (name: string) => page.screenshot({ path: path.join("e2e", ".screens", `${info.project.name}-echec-${name}.png`), fullPage: true });

  // Arrivée depuis l'accueil avec l'aventure sur mesure présélectionnée.
  await page.goto("/creer?aventure=sur-mesure");
  await addFirstAnimal(page, "Moka");

  await expect(page.getByRole("radio", { name: /Votre idée, votre film/ })).toHaveAttribute("aria-checked", "true");
  const submit = page.getByRole("button", { name: "Voir mon aperçu gratuit" });
  await expect(submit).toBeDisabled(); // il faut d'abord décrire l'idée
  await page.getByLabel("Racontez l'aventure en quelques phrases").fill("Moka est pâtissier à Paris et prépare un immense gâteau à la crème.");
  await shot("1-sur-mesure");

  // Aperçu : échec forcé, puis relance réussie.
  await forceFailure(request, "preview_image");
  await submit.click();
  await expect(page.getByRole("heading", { name: "Oups, la prise est ratée" })).toBeVisible({ timeout: 60_000 });
  await shot("2-apercu-echec");
  await page.getByRole("button", { name: "Relancer mon aperçu" }).click();
  await expect(page.getByRole("heading", { name: /Moka dans/ })).toBeVisible({ timeout: 60_000 });

  // Film : échec forcé après paiement, puis relance sans repayer.
  await page.getByRole("link", { name: /Donner vie à mon film/ }).click();
  await page.getByLabel("Votre adresse e-mail").fill("moka@exemple.fr");
  await page.getByLabel("Google Pay").check();
  await forceFailure(request, "video");
  await page.getByRole("button", { name: /^Payer/ }).click();
  await expect(page.getByRole("heading", { name: "Coupez ! On la refait" })).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText("sans rien repayer")).toBeVisible();
  await shot("3-film-echec");
  await page.getByRole("button", { name: "Relancer mon film" }).click();
  await expect(page.getByRole("heading", { name: "Le film de Moka est prêt !" })).toBeVisible({ timeout: 90_000 });
});

test("la vidéo est servie par morceaux (requêtes partielles)", async ({ request }) => {
  const res = await request.get("/media/templates/roi-des-pistes/preview.mp4", { headers: { Range: "bytes=0-99" } });
  expect(res.status()).toBe(206);
});

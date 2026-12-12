import { expect, test } from "@playwright/test";
import path from "node:path";
import { addFirstAnimal } from "./helpers";

test("le client supprime lui-même sa création et ses photos", async ({ page, request }, info) => {
  await page.goto("/creer");
  await addFirstAnimal(page, "Caramel");
  await page.getByRole("radio", { name: /Le roi des pistes/ }).click();
  await page.getByRole("button", { name: "Voir mon aperçu gratuit" }).click();
  await expect(page.getByRole("heading", { name: /Caramel dans/ })).toBeVisible({ timeout: 60_000 });

  // La durée de conservation est annoncée, et la suppression demande une confirmation.
  await expect(page.getByText(/conservés 7 jours/)).toBeVisible();
  const token = page.url().split("/commande/")[1];
  const photoUrl = await page.evaluate(async (t) => {
    const r = await (await fetch(`/api/orders/${t}`)).json();
    return r.order.animals[0].photos[0].url as string;
  }, token);
  expect((await request.get(photoUrl)).status()).toBe(200);

  await page.getByRole("button", { name: "Supprimer ma création et mes photos" }).click();
  await expect(page.getByRole("heading", { name: "Supprimer cette création ?" })).toBeVisible();
  await page.screenshot({ path: path.join("e2e", ".screens", `${info.project.name}-suppression-1-confirmation.png`), fullPage: true });
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByRole("heading", { name: "Supprimer cette création ?" })).toHaveCount(0);

  await page.getByRole("button", { name: "Supprimer ma création et mes photos" }).click();
  await page.getByRole("button", { name: "Oui, supprimer" }).click();
  await expect(page.getByRole("heading", { name: "C'est supprimé" })).toBeVisible();
  await page.screenshot({ path: path.join("e2e", ".screens", `${info.project.name}-suppression-2-terminee.png`), fullPage: true });

  // Plus rien n'est accessible : ni la commande, ni la photo, ni l'aperçu.
  expect((await request.get(`/api/orders/${token}`)).status()).toBe(404);
  expect((await request.get(photoUrl)).status()).toBe(404);
  expect((await request.get(`/api/orders/${token}/preview`)).status()).toBe(404);
  await page.reload();
  await expect(page.getByRole("heading", { name: /ne correspond à aucun film/ })).toBeVisible();
});

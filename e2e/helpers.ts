import { expect, type Page } from "@playwright/test";
import path from "node:path";

export const fixture = (name: string) => path.join(__dirname, "fixtures", name);

/** Écran « qui est-ce ? » : prénom (et espèce éventuelle), puis passage à l'écran des photos. */
export async function presentAnimal(page: Page, name: string, species?: string) {
  await page.getByLabel("Son prénom").fill(name);
  if (species) await page.getByRole("group", { name: "C'est un…" }).getByRole("button", { name: species }).click();
  await page.getByRole("button", { name: "Continuer" }).click();
  await expect(page.getByRole("heading", { name: `Les photos de ${name}` })).toBeVisible();
}

/** Étape 1 complète pour un seul animal : présentation, une photo, puis passage au choix de l'aventure. */
export async function addFirstAnimal(page: Page, name: string, photo = "caramel-1.jpg") {
  await presentAnimal(page, name);
  await page.getByTestId("animal-0-file").setInputFiles(fixture(photo));
  await expect(page.getByRole("img", { name: `Photo 1 de ${name}` })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Continuer" }).click();
}

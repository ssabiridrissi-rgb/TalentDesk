import { expect, type Page } from "@playwright/test";

/** Connecte un compte de démonstration. */
export async function connecter(page: Page, compte: string, chemin = "/") {
  await page.goto(chemin);
  await page.getByLabel("Adresse e-mail").fill(`${compte}@talentdesk.test`);
  await page.getByLabel("Mot de passe", { exact: true }).fill("TalentDesk2026");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("navigation", { name: "Menu principal", includeHidden: true })).toBeAttached();
}

export async function changerDeCompte(page: Page, compte: string, chemin = "/") {
  await page.getByRole("button", { name: "Quitter" }).click();
  await connecter(page, compte, chemin);
}

/** Lundi situé au moins `jours` jours après aujourd'hui, au format AAAA-MM-JJ, puis le vendredi de la même semaine. */
export function semaineApres(jours: number): [string, string] {
  const lundi = new Date();
  lundi.setDate(lundi.getDate() + jours);
  while (lundi.getDay() !== 1) lundi.setDate(lundi.getDate() + 1);
  const vendredi = new Date(lundi);
  vendredi.setDate(vendredi.getDate() + 4);
  return [lundi.toLocaleDateString("sv"), vendredi.toLocaleDateString("sv")];
}

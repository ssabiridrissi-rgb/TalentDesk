import { expect, test } from "@playwright/test";

import { connecter } from "./outils";

const PAGES = [
  "/annee", "/assistant", "/formations", "/dossier", "/gestion/demandes", "/gestion/demandes?vue=toutes", "/gestion/demandes?vue=calendrier",
  "/gestion/employes", "/gestion/employes/1", "/gestion/employes/nouveau", "/gestion/sessions", "/gestion/documents", "/gestion/assistant",
];

for (const [appareil, viewport] of Object.entries({ ordinateur: { width: 1280, height: 800 }, telephone: { width: 375, height: 720 } })) {
  test(`toutes les pages s'affichent sans erreur ni débordement (${appareil})`, async ({ page }) => {
    const erreurs: string[] = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    page.on("console", (m) => m.type() === "error" && erreurs.push(m.text()));
    await page.setViewportSize(viewport);
    await connecter(page, "rh");
    for (const chemin of PAGES) {
      await page.goto(chemin);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByText("Chargement…")).toHaveCount(0);
      await expect(page).toHaveURL(chemin);
      const depassement = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(depassement, `${chemin} dépasse en largeur`).toBeLessThanOrEqual(0);
      if (process.env.CAPTURES) await page.screenshot({ path: `${process.env.CAPTURES}/${appareil}${chemin.replaceAll(/\W/g, "-")}.png`, fullPage: true });
    }
    expect(erreurs).toEqual([]);
  });
}

test("sur téléphone, le menu se déplie et le mur montre un seul mois", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 720 });
  await connecter(page, "manager");
  await expect(page.getByRole("heading", { level: 1, name: /attend/ })).toBeVisible();
  const menu = page.locator(".ouvrir-menu");
  await menu.click();
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("link", { name: "Mon année" }).click();
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator(".mur-mois")).toBeVisible();
  await expect(page.locator(".mur-annee")).toHaveCount(0);
});

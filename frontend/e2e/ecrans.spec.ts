import { expect, test } from "@playwright/test";

import { connecter } from "./outils";

const PAGES = [
  "/tableau-de-bord", "/assistant", "/demandes", "/demandes/nouvelle", "/calendrier", "/formations", "/dossier",
  "/equipe/demandes", "/equipe/calendrier", "/gestion/demandes", "/gestion/dossiers", "/gestion/dossiers/1",
  "/gestion/formations", "/gestion/comptes", "/gestion/documents", "/gestion/assistant",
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
      expect(new URL(page.url()).pathname).toBe(chemin);
      const depassement = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(depassement, `${chemin} dépasse en largeur`).toBeLessThanOrEqual(0);
      if (process.env.CAPTURES) await page.screenshot({ path: `${process.env.CAPTURES}/${appareil}${chemin.replaceAll("/", "-")}.png`, fullPage: true });
    }
    expect(erreurs).toEqual([]);
  });
}

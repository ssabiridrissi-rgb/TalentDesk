import { expect, test } from "@playwright/test";

import { changerDeCompte, connecter, semaineApres } from "./outils";

test("un mauvais mot de passe est refusé avec un message", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByText("Saisissez votre adresse e-mail.")).toBeVisible();
  await expect(page.getByLabel("Adresse e-mail")).toBeFocused();
  await page.getByLabel("Adresse e-mail").fill("karim@talentdesk.test");
  await page.getByLabel("Mot de passe", { exact: true }).fill("faux");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("alert")).toContainText("Adresse ou mot de passe incorrect");
});

test("chaque rôle voit seulement ses pages", async ({ page }) => {
  // Une adresse interdite renvoie au tableau de bord.
  await connecter(page, "karim", "/gestion/dossiers");
  await expect(page).toHaveURL(/tableau-de-bord/);
  const menu = page.getByRole("navigation", { name: "Menu principal" });
  await expect(menu.getByRole("link", { name: "Demandes à valider" })).toHaveCount(0);

  await changerDeCompte(page, "manager");
  await expect(menu.getByRole("link", { name: "Demandes à valider" })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Dossiers" })).toHaveCount(0);

  await changerDeCompte(page, "rh");
  await expect(menu.getByRole("link", { name: "Dossiers" })).toBeVisible();
});

test("une session expirée ramène à la connexion, puis à la page demandée", async ({ page }) => {
  await connecter(page, "karim", "/dossier");
  await expect(page.getByRole("heading", { name: "Mon dossier" })).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("talentdesk.jeton", "faux"));
  await page.reload();
  await expect(page.getByText("Votre session a expiré")).toBeVisible();
  await page.getByLabel("Adresse e-mail").fill("karim@talentdesk.test");
  await page.getByLabel("Mot de passe", { exact: true }).fill("TalentDesk2026");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/dossier$/);
});

test("un congé suit tout son parcours : simulation, demande, validation, solde", async ({ page }) => {
  const [lundi, vendredi] = semaineApres(100);
  await connecter(page, "karim", "/demandes/nouvelle");
  await page.getByLabel("Premier jour").fill(lundi);
  await page.getByLabel("Dernier jour").fill(vendredi);
  await expect(page.getByText("Toutes les règles sont respectées.")).toBeVisible();
  // 5 jours, ou 4 si un jour férié tombe cette semaine-là.
  const jours = parseInt(await page.locator("dt", { hasText: "Jours décomptés" }).locator("+ dd").innerText());
  await page.getByRole("button", { name: "Envoyer la demande" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Envoyer la demande" }).click();
  await expect(page.getByText(/Demande DEM-0021 envoyée/)).toBeVisible();
  await expect(page.getByRole("article", { name: /DEM-0021/ })).toContainText("En attente");

  // Le refus demande une raison ; le curseur va sur le champ manquant.
  await changerDeCompte(page, "manager", "/equipe/demandes");
  await page.getByRole("button", { name: /Refuser la demande de Karim Alaoui/ }).click();
  const fenetre = page.getByRole("dialog");
  await fenetre.getByRole("button", { name: "Refuser la demande" }).click();
  await expect(fenetre.getByLabel("Raison du refus")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(fenetre).toHaveCount(0);

  await page.getByRole("button", { name: /Valider la demande de Karim Alaoui/ }).click();
  await fenetre.getByRole("button", { name: "Valider la demande" }).click();
  await expect(page.getByText("Demande DEM-0021 validée.")).toBeVisible();

  await changerDeCompte(page, "karim", "/dossier");
  await expect(page.getByText(`${12 - jours} jours disponibles`)).toBeVisible();
});

test("le simulateur montre les règles non respectées et bloque l'envoi", async ({ page }) => {
  const [lundi, vendredi] = semaineApres(3);
  await connecter(page, "mehdi", "/demandes/nouvelle");
  await page.getByLabel("Premier jour").fill(lundi);
  await page.getByLabel("Dernier jour").fill(vendredi);
  await expect(page.getByText(/de préavis/)).toBeVisible();
  await page.getByRole("button", { name: "Envoyer la demande" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByRole("radio", { name: "Télétravail" }).check();
  await page.getByRole("button", { name: "Mois suivant" }).click();
  await page.locator(".grille-mois button").nth(3).click();
  await expect(page.getByText(/3 mois d'ancienneté/)).toBeVisible();
});

test("une demande en attente peut être annulée après confirmation", async ({ page }) => {
  await connecter(page, "omar", "/demandes?statut=en_attente");
  await page.getByRole("article", { name: /Congé annuel/ }).getByRole("button", { name: "Annuler la demande" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Annuler la demande" }).click();
  await expect(page.getByText(/annulée\.$/)).toBeVisible();
  await expect(page.getByRole("article", { name: /Congé annuel/ })).toHaveCount(0);
});

test("le catalogue se filtre et mène à la demande d'inscription", async ({ page }) => {
  await connecter(page, "nadia", "/formations");
  await page.getByLabel("Compétence ou titre").fill("donnees");
  await expect(page.getByRole("article")).toHaveCount(2);
  await page.getByRole("link", { name: "Demander une place : Analyse de données avec Excel" }).click();
  await expect(page.getByText("Toutes les règles sont respectées.")).toBeVisible();
  await expect(page.getByLabel("Session")).toHaveValue("4");
});

test("une attestation se télécharge et se vérifie sans compte", async ({ page }) => {
  await connecter(page, "karim", "/demandes?type=attestation");
  const telechargement = page.waitForEvent("download");
  await page.getByRole("button", { name: "Télécharger l'attestation" }).click();
  expect((await telechargement).suggestedFilename()).toBe("attestation-DEM-0003.pdf");

  await page.getByRole("button", { name: "Se déconnecter" }).click();
  await page.goto("/verifier/DEMO000003");
  await expect(page.getByRole("heading", { name: "Attestation authentique" })).toBeVisible();
  await expect(page.getByText("Karim Alaoui")).toBeVisible();
  await page.goto("/verifier/FAUX");
  await expect(page.getByText("Aucune attestation ne porte ce code.")).toBeVisible();
});

test("le RH modifie un dossier, une session et un compte", async ({ page }) => {
  await connecter(page, "rh", "/gestion/dossiers");
  await page.getByRole("link", { name: "Karim Alaoui" }).click();
  await page.getByRole("button", { name: "Modifier le dossier" }).click();
  await page.getByLabel("Poste").fill("Chef de projet");
  await page.getByRole("button", { name: "Enregistrer le dossier" }).click();
  await expect(page.getByText("Chef de projet", { exact: true })).toBeVisible();

  const menu = page.getByRole("navigation", { name: "Menu principal" });
  await menu.getByRole("link", { name: "Sessions de formation" }).click();
  await page.getByRole("button", { name: "Ajouter une session" }).click();
  const fenetre = page.getByRole("dialog");
  const [lundi] = semaineApres(40);
  await fenetre.getByLabel("Titre").fill("Git en équipe");
  await fenetre.getByLabel("Compétence").fill("Programmation");
  await fenetre.getByLabel("Premier jour").fill(lundi);
  await fenetre.getByLabel("Dernier jour").fill(lundi);
  await fenetre.getByRole("button", { name: "Ajouter la session" }).click();
  await expect(page.getByRole("cell", { name: "Git en équipe", exact: true })).toBeVisible();

  await menu.getByRole("link", { name: "Comptes" }).click();
  await page.getByRole("button", { name: "Désactiver le compte de Omar Idrissi" }).click();
  await fenetre.getByRole("button", { name: "Désactiver le compte" }).click();
  await expect(page.getByRole("button", { name: "Réactiver le compte de Omar Idrissi" })).toBeVisible();
});

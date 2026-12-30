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
  // Une adresse interdite renvoie à l'accueil du rôle.
  await connecter(page, "karim", "/gestion/employes");
  await expect(page).toHaveURL(/\/annee$/);
  const menu = page.getByRole("navigation", { name: "Menu principal" });
  await expect(menu.getByRole("link", { name: "Mon équipe" })).toHaveCount(0);

  await changerDeCompte(page, "manager");
  await expect(page).toHaveURL(/\/equipe$/);
  await expect(menu.getByRole("link", { name: "Mon équipe" })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Employés" })).toHaveCount(0);

  // Le RH a deux menus courts : la gestion, et son espace personnel.
  await changerDeCompte(page, "rh");
  await expect(menu.getByRole("link", { name: "Employés" })).toBeVisible();
  await page.getByRole("link", { name: "Mon espace" }).click();
  await expect(menu.getByRole("link", { name: "Mon année" })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Employés" })).toHaveCount(0);
  await page.getByRole("link", { name: "Gestion RH" }).click();
  await expect(menu.getByRole("link", { name: "Employés" })).toBeVisible();
});

test("une session expirée ramène à la connexion, puis à la page demandée", async ({ page }) => {
  await connecter(page, "karim", "/dossier");
  await expect(page.getByRole("heading", { level: 1, name: "Karim Alaoui" })).toBeVisible();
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
  await connecter(page, "karim", "/annee");
  await page.getByLabel("Premier jour").fill(lundi);
  await page.getByLabel("Dernier jour").fill(vendredi);
  // 5 jours, ou 4 si un jour férié tombe cette semaine-là.
  const jours = parseInt(await page.getByText(/jours ouvrés\. Il vous en restera/).innerText());
  await page.getByRole("button", { name: "Envoyer à Salma" }).click();
  await expect(page.getByText("Demande DEM-0021 envoyée")).toBeVisible();
  await expect(page.getByRole("article", { name: /DEM-0021/ })).toContainText("En attente");

  // Le refus demande une raison ; le curseur va sur le champ manquant.
  await changerDeCompte(page, "manager");
  await page.getByRole("list", { name: "Demandes à décider" }).getByRole("button", { name: /Karim/ }).click();
  await page.getByRole("button", { name: "Refuser", exact: true }).click();
  await page.getByRole("button", { name: "Refuser la demande" }).click();
  await expect(page.getByText("Écrivez la raison du refus.")).toBeVisible();
  await expect(page.getByLabel("Expliquez votre refus à Karim")).toBeFocused();
  await page.getByRole("button", { name: "Retour" }).click();

  await page.getByRole("button", { name: "Valider pour Karim" }).click();
  await expect(page.getByText(/Demande DEM-0021 validée\./)).toBeVisible();

  await changerDeCompte(page, "karim", "/dossier");
  await expect(page.getByText(`${12 - jours} jours disponibles`)).toBeVisible();
});

test("le mur se remplit au clic et au clavier", async ({ page }) => {
  const [lundi, vendredi] = semaineApres(60);
  await connecter(page, "karim", "/annee");
  await page.locator(`[data-jour="${lundi}"]`).click();
  await expect(page.getByLabel("Premier jour")).toHaveValue(lundi);
  await expect(page.locator(`[data-jour="${lundi}"]`)).toBeFocused();
  for (let n = 0; n < 4; n++) await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  // Un jour férié est sauté : le dernier jour peut tomber après le vendredi.
  expect((await page.getByLabel("Dernier jour").inputValue()) >= vendredi).toBe(true);
  await page.getByRole("button", { name: "Effacer" }).click();
  await expect(page.getByLabel("Premier jour")).toHaveValue("");
});

test("le simulateur montre les règles non respectées et bloque l'envoi", async ({ page }) => {
  const [lundi, vendredi] = semaineApres(3);
  await connecter(page, "mehdi", "/annee");
  await page.getByLabel("Premier jour").fill(lundi);
  await page.getByLabel("Dernier jour").fill(vendredi);
  await expect(page.getByText(/de préavis/)).toBeVisible();
  await expect(page.getByRole("button", { name: /^Envoyer/ })).toHaveCount(0);

  await page.getByRole("button", { name: "Télétravail" }).click();
  await page.locator(`[data-jour="${vendredi}"]`).click();
  await expect(page.getByText(/3 mois d'ancienneté/)).toBeVisible();
  await expect(page.getByRole("button", { name: /^Envoyer/ })).toHaveCount(0);
});

test("une demande en attente peut être annulée après confirmation", async ({ page }) => {
  await connecter(page, "omar", "/annee?statut=en_attente");
  await page.getByRole("article", { name: /Congé annuel/ }).getByRole("button", { name: "Annuler la demande" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Annuler la demande" }).click();
  await expect(page.getByText(/annulée\.$/)).toBeVisible();
  await expect(page.getByRole("article", { name: /Congé annuel/ })).toHaveCount(0);
});

test("le catalogue se filtre et une place se demande", async ({ page }) => {
  await connecter(page, "nadia", "/formations");
  await page.getByLabel("Compétence ou titre").fill("donnees");
  await expect(page.getByRole("article")).toHaveCount(2);
  await page.getByRole("button", { name: "Demander une place : Analyse de données avec Excel" }).click();
  const fenetre = page.getByRole("dialog", { name: "Analyse de données avec Excel" });
  await expect(fenetre.getByText("Toutes les règles sont respectées.")).toBeVisible();
  await fenetre.getByRole("button", { name: "Envoyer à Salma" }).click();
  await expect(page.getByText(/Demande DEM-0021 envoyée/)).toBeVisible();
  await expect(page.getByRole("article", { name: "Analyse de données avec Excel" })).toContainText("Déjà demandée");
});

test("une attestation se télécharge et se vérifie sans compte", async ({ page }) => {
  await connecter(page, "karim", "/dossier");
  const telechargement = page.waitForEvent("download");
  await page.getByRole("button", { name: "Télécharger le PDF" }).click();
  expect((await telechargement).suggestedFilename()).toBe("attestation-DEM-0003.pdf");

  await page.getByRole("button", { name: "Quitter" }).click();
  await page.goto("/verifier/DEMO000003");
  await expect(page.getByRole("heading", { name: "C'est un vrai." })).toBeVisible();
  await expect(page.getByText(/Karim Alaoui/)).toBeVisible();
  await page.goto("/verifier/FAUX");
  await expect(page.getByText("Aucune attestation ne porte ce code.")).toBeVisible();
});

test("le RH décide une attestation et la voit scellée", async ({ page }) => {
  await connecter(page, "rh");
  await page.getByRole("button", { name: /Mehdi Chraibi/ }).click();
  await page.getByRole("button", { name: "Poser le sceau" }).click();
  await expect(page.getByText(/Code [A-Z0-9]+/)).toBeVisible();
});

test("le RH modifie un dossier, un compte et une session", async ({ page }) => {
  await connecter(page, "rh", "/gestion/employes");
  await page.getByRole("button", { name: /Omar Idrissi/ }).click();
  await page.getByLabel("Poste", { exact: true }).fill("Testeur senior");
  await page.getByLabel("Peut se connecter").uncheck();
  await page.getByRole("button", { name: "Enregistrer le dossier" }).click();
  await expect(page.getByText("Dossier de Omar Idrissi enregistré.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Omar Idrissi/ })).toContainText("Testeur senior, compte désactivé");

  await page.getByRole("link", { name: "Sessions" }).click();
  const [lundi] = semaineApres(40);
  await page.getByLabel("Titre").fill("Git en équipe");
  await page.getByLabel("Compétence").fill("Programmation");
  await page.getByLabel("Premier jour").fill(lundi);
  await page.getByRole("button", { name: "Ajouter la session" }).click();
  await expect(page.getByRole("list", { name: "Sessions à venir" })).toContainText("Git en équipe");

  // Un compte désactivé ne se connecte plus.
  await page.getByRole("button", { name: "Quitter" }).click();
  await page.getByLabel("Adresse e-mail").fill("omar@talentdesk.test");
  await page.getByLabel("Mot de passe", { exact: true }).fill("TalentDesk2026");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
});

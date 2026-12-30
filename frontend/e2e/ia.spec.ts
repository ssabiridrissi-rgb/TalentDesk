import { expect, test } from "@playwright/test";

import { changerDeCompte, connecter } from "./outils";

const CONGE = "Je veux être en congé du 5 au 9 avril. Est-ce possible ? Si oui, fais la demande.";

test("l'assistant montre ses étapes, ses sources, puis crée la demande après le « oui »", async ({ page }) => {
  await connecter(page, "karim", "/assistant");
  await page.getByLabel("Votre message").fill(CONGE);
  await page.keyboard.press("Enter");
  await expect(page.locator(".suivi")).toContainText("Contrat lu"); // suivi en direct
  await page.getByRole("button", { name: "Confirmer la demande" }).waitFor();

  await page.getByText("2 sources").click();
  await expect(page.getByText("5. Préavis à respecter")).toBeVisible();
  await page.getByText("3 outils utilisés").click();
  await expect(page.getByText("calculer_conges")).toBeVisible();

  await page.getByRole("button", { name: "Confirmer la demande" }).click();
  await expect(page.getByText(/Demande DEM-0021 créée/)).toBeVisible();
  await expect(page.getByText("Demande confirmée")).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirmer la demande" })).toHaveCount(0);

  // La conversation est gardée après un rechargement.
  await page.reload();
  await expect(page.getByText(/Demande DEM-0021 créée/)).toBeVisible();
  await page.getByRole("link", { name: "Voir mes demandes" }).click();
  await expect(page.getByRole("article", { name: /DEM-0021/ })).toBeVisible();
});

test("refuser le récapitulatif ne crée rien", async ({ page }) => {
  await connecter(page, "karim", "/assistant");
  await page.getByLabel("Votre message").fill(CONGE);
  await page.getByRole("button", { name: "Envoyer" }).click();
  await page.getByRole("log").getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByText("Demande abandonnée")).toBeVisible();
  await page.goto("/demandes");
  await expect(page.getByRole("article", { name: /DEM-0003/ })).toBeVisible();
  await expect(page.getByRole("article", { name: /DEM-0021/ })).toHaveCount(0);
});

test("une réponse lente ne s'affiche pas dans une autre conversation", async ({ page }) => {
  await connecter(page, "karim", "/assistant");
  await page.getByRole("button", { name: "Combien de jours de congé me reste-t-il ?" }).click();
  await expect(page.getByText("Vous avez 12 jours de congé annuel.")).toBeVisible();
  await page.getByLabel("Votre message").fill("Quel est le préavis ?");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Nouvelle conversation" }).click();
  await expect(page.getByText("Une réponse est en préparation dans une autre conversation.")).toBeVisible();
  await expect(page.getByText("Entrée pour envoyer")).toBeVisible(); // la réponse est arrivée
  await expect(page.getByRole("article")).toHaveCount(0);
  await page.getByRole("button", { name: /Combien de jours/ }).first().click();
  await expect(page.getByText(/Le préavis est de 15 jours/)).toBeVisible();
});

test("le RH remplace un document après confirmation, et lit le journal", async ({ page }) => {
  await connecter(page, "karim", "/assistant");
  await page.getByRole("button", { name: "Combien de jours de congé me reste-t-il ?" }).click();
  await expect(page.getByText("Vous avez 12 jours de congé annuel.")).toBeVisible();

  await changerDeCompte(page, "rh", "/gestion/documents");
  await page.getByRole("button", { name: "Nouvelle version de Charte de télétravail" }).click();
  const fenetre = page.getByRole("dialog");
  await fenetre.getByLabel("Fichier").setInputFiles({ name: "charte.txt", mimeType: "text/plain", buffer: Buffer.from("Règle") });
  await fenetre.getByRole("button", { name: "Importer le document" }).click();
  await fenetre.getByRole("button", { name: "Remplacer le document" }).click();
  await expect(page.getByText(/Document importé/)).toBeVisible();
  await expect(page.getByRole("row", { name: /Charte de télétravail/ })).toHaveCount(2);

  await page.getByRole("link", { name: "Contrôle de l'assistant" }).click();
  await expect(page.getByRole("cell", { name: "Solde lu" })).toBeVisible();
});

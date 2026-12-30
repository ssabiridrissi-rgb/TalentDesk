import type { AppelOutil, Confirmation, Message, Saisie, Source } from "../api/types";
import { ajouterJours, aujourdhui, ecrireCourt, versDate } from "../outils/dates";
import { type Base, type Employe } from "./donnees";
import { creer, ErreurSimulee, etudier, joursEnAttente, maintenant, moisComplets, placesRestantes, verifier } from "./regles";

/**
 * Faux assistant : il reconnaît quelques mots et répond au format du service IA.
 * Il sert à régler l'écran, pas à juger les réponses. Le vrai agent est dans ia/.
 */

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

const PREAVIS: Source = {
  document: "Politique de congés",
  section: "5. Préavis à respecter",
  version: 2,
  date_effet: "2026-09-01",
  extrait:
    "Règle : Le préavis est le nombre de jours calendaires entre le jour de la demande et le premier jour d'absence. Il est de 3 jours pour un congé de moins de 5 jours décomptés. Il est de 15 jours pour un congé de 5 jours décomptés ou plus.\nExceptions : le congé exceptionnel n'a pas de préavis, car l'événement peut être imprévu.",
};
const SOLDE: Source = {
  document: "Politique de congés",
  section: "6. Solde nécessaire",
  version: 2,
  date_effet: "2026-09-01",
  extrait:
    "Règle : Un congé annuel est possible seulement si le solde est suffisant. Les demandes déjà en attente sont prises en compte dans ce contrôle. Les jours sont retirés du solde quand la demande est validée.",
};
const TELETRAVAIL: Source = {
  document: "Charte de télétravail",
  section: "3. Nombre de jours par semaine",
  version: 1,
  date_effet: "2026-01-15",
  extrait: "Règle : Le télétravail est limité à 2 jours par semaine, du lundi au vendredi.",
};

type Reponse = Pick<Message, "texte" | "sources" | "outils" | "confirmation">;
type Contexte = {
  base: Base;
  employe: Employe;
  /** Appelle un faux outil : l'étape apparaît dans le suivi en direct. */
  appeler: (nom: string, parametres: Record<string, unknown>, donnees: () => Record<string, unknown>) => Promise<AppelOutil>;
};

// Demandes préparées, en attente du « oui ».
const PREPAREES = new Map<string, Saisie>();

/** Lit « du 5 au 9 avril » ou « le 12 mars », dans les douze prochains mois. */
function lireDates(texte: string): string[] {
  const trouve = new RegExp(`(?:du\\s+)?(\\d{1,2})(?:er)?(?:\\s+au\\s+(\\d{1,2}))?\\s+(${MOIS.join("|")})(?:\\s+(\\d{4}))?`, "i").exec(texte);
  if (!trouve) return [];
  const [, debut, fin = debut, mois, annee] = trouve;
  const ecrire = (a: number, jour: string) => `${a}-${String(MOIS.indexOf(mois.toLowerCase()) + 1).padStart(2, "0")}-${jour.padStart(2, "0")}`;
  let an = annee ? Number(annee) : versDate(aujourdhui()).getFullYear();
  if (!annee && ecrire(an, debut) < aujourdhui()) an += 1;
  return [ecrire(an, debut), ecrire(an, fin)];
}

async function preparer(contexte: Contexte, saisie: Saisie, sources: Source[], nom: string): Promise<Reponse> {
  const { base, employe, appeler } = contexte;
  const controle = await appeler("verifier_demande_rh", saisie, () => verifier(base, employe, saisie));
  const etude = controle.succes ? etudier(base, employe, saisie) : null;
  if (!etude || etude.anomalies.length) {
    const erreur = controle.resultat.erreur as { message: string } | undefined;
    const problemes = etude ? etude.anomalies.map((a) => `- ${a.message}`).join("\n") : `- ${erreur?.message}`;
    return { texte: `Cette demande n'est pas conforme :\n${problemes}\nRien n'a été créé.`, sources, outils: [controle], confirmation: null };
  }
  const confirmation: Confirmation = {
    id: crypto.randomUUID(),
    type: saisie.type,
    dates: saisie.dates,
    nombre_jours: etude.nombre_jours,
    solde_restant: etude.solde_restant,
    motif: saisie.motif ?? null,
    validateur: etude.validateur,
  };
  PREPAREES.set(confirmation.id, saisie);
  const lignes = [`Voici la demande : ${nom}.`];
  if (saisie.type === "conge") lignes.push(`Jours décomptés : ${etude.nombre_jours}.`, `Solde de congé annuel après validation : ${etude.solde_restant} jours.`);
  lignes.push(`Validation par : ${etude.validateur}.`, "Confirmez-vous cette demande ?");
  return { texte: lignes.join("\n"), sources, outils: [controle], confirmation };
}

const repondreTexte = (texte: string, sources: Source[] = [], outils: AppelOutil[] = []): Reponse => ({ texte, sources, outils, confirmation: null });

async function chercherFormations({ base, appeler }: Contexte, texte: string): Promise<Reponse> {
  const competence = ["python", "données"].find((mot) => texte.includes(mot)) ?? "";
  const sessions = base.sessions.filter((s) => s.date_debut > aujourdhui() && s.titre.toLowerCase().includes(competence)).slice(0, 4);
  const outil = await appeler("rechercher_formations", competence ? { competence } : {}, () => ({
    sessions: sessions.map(({ description: _d, competence: _c, places: _p, ...s }) => ({ ...s, places_restantes: placesRestantes(base, s.id) })),
  }));
  const lignes = sessions.map((s) => {
    const lieu = s.modalite === "distance" ? "à distance" : "en présentiel";
    return `- ${s.titre}, du ${ecrireCourt(s.date_debut)} au ${ecrireCourt(s.date_fin)}, ${lieu}`;
  });
  return repondreTexte(`Voici les sessions trouvées :\n${lignes.join("\n")}\nLaquelle vous intéresse ?`, [], [outil]);
}

function demanderAttestation(contexte: Contexte, message: string): Promise<Reponse> | Reponse {
  const sous_type = /salaire/i.test(message) ? "salaire" : "travail";
  const debut = message.toLowerCase().indexOf("pour ");
  const motif = debut < 0 ? "" : message.slice(debut + 5).replace(/[.?!]$/, "").trim();
  if (!motif) return repondreTexte("Quel est le motif de cette attestation ? Par exemple : « pour un dossier de location ».");
  return preparer(contexte, { type: "attestation", sous_type, dates: [], motif }, [], `attestation de ${sous_type}`);
}

async function lireSolde({ base, employe, appeler }: Contexte): Promise<Reponse> {
  const outil = await appeler("consulter_dossier_employe", { rubrique: "soldes" }, () => ({
    rubrique: "soldes",
    elements: [{ type_conge: "annuel", solde: employe.solde }],
  }));
  const attente = joursEnAttente(base, employe);
  const suite = attente ? `, dont ${attente} déjà demandés` : "";
  return repondreTexte(`Vous avez ${employe.solde} jours de congé annuel${suite}.`, [], [outil]);
}

async function demanderConge(contexte: Contexte, dates: string[]): Promise<Reponse> {
  const { base, employe, appeler } = contexte;
  const dossier = await appeler("consulter_dossier_employe", { rubrique: "contrat" }, () => ({
    rubrique: "contrat",
    elements: [{ type_contrat: employe.type_contrat, anciennete_mois: moisComplets(employe.date_embauche) }],
  }));
  const calcul = await appeler("calculer_conges", { date_debut: dates[0], date_fin: dates[1], type_conge: "annuel" }, () => {
    const etude = etudier(base, employe, { type: "conge", sous_type: "annuel", dates });
    return { jours_decomptes: etude.nombre_jours, solde_actuel: employe.solde, solde_restant: etude.solde_restant };
  });
  const nom = `congé annuel du ${ecrireCourt(dates[0])} au ${ecrireCourt(dates[1])}`;
  const reponse = await preparer(contexte, { type: "conge", sous_type: "annuel", dates }, [PREAVIS, SOLDE], nom);
  return { ...reponse, outils: [dossier, calcul, ...reponse.outils] };
}

export async function repondreMessage(contexte: Contexte, message: string): Promise<Reponse> {
  const texte = message.toLowerCase();
  const dates = lireDates(texte);
  const parleDeConge = /cong|absen|vacances/.test(texte);

  if (/formation|python|données/.test(texte)) return chercherFormations(contexte, texte);
  if (texte.includes("attestation")) return demanderAttestation(contexte, message);
  if (texte.includes("télétravail")) {
    if (!dates.length) return repondreTexte("Le télétravail est limité à 2 jours par semaine. Quels jours souhaitez-vous ?", [TELETRAVAIL]);
    return preparer(contexte, { type: "teletravail", dates: [...new Set(dates)] }, [TELETRAVAIL], "télétravail");
  }
  if (/solde|combien/.test(texte) && !dates.length) return lireSolde(contexte);
  if (parleDeConge && dates.length) return demanderConge(contexte, dates);
  if (texte.includes("préavis")) {
    return repondreTexte(
      "Le préavis est de 15 jours pour une semaine de congé ou plus, et de 3 jours en dessous (Politique de congés, section 5. Préavis à respecter, en vigueur depuis le 1er septembre 2026).",
      [PREAVIS],
    );
  }
  if (parleDeConge) return repondreTexte(`Quelles sont les dates de votre congé ? Par exemple : « du ${Number(ajouterJours(aujourdhui(), 30).slice(8))} au … ».`);
  return repondreTexte("Je n'ai pas trouvé cette information dans les documents RH. Contactez le service RH.");
}

export async function repondreConfirmation(contexte: Contexte, id: string, accepte: boolean): Promise<Reponse> {
  const saisie = PREPAREES.get(id);
  if (!saisie) throw new ErreurSimulee("INTROUVABLE", "Cette confirmation n'est plus en attente.");
  PREPAREES.delete(id);
  if (!accepte) return { texte: "D'accord, je n'ai rien créé.", sources: [], outils: [], confirmation: null };
  const { base, employe, appeler } = contexte;
  const outil = await appeler("creer_demande_rh", saisie, () => {
    const demande = creer(base, employe, saisie, "assistant");
    return { numero: `DEM-${String(demande.id).padStart(4, "0")}`, statut: demande.statut, validateur: etudier(base, employe, saisie).validateur };
  });
  const donnees = outil.resultat.donnees as { numero: string; validateur: string } | undefined;
  const texte = donnees
    ? `Demande ${donnees.numero} créée. Elle est en attente de validation par : ${donnees.validateur}.`
    : (outil.resultat.erreur as { message: string }).message;
  return { texte, sources: [], outils: [outil], confirmation: null };
}

export function creerMessage(id: number, auteur: Message["auteur"], contenu: Partial<Message>): Message {
  return {
    id,
    auteur,
    texte: "",
    sources: [],
    outils: [],
    confirmation: null,
    confirmation_etat: null,
    duree_ms: null,
    cree_le: maintenant(),
    ...contenu,
  };
}

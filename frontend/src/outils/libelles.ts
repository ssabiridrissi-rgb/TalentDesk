import type { Demande, EtatConfirmation, Modalite, Role, SousType, Statut, TypeDemande } from "../api/types";
import { ecrireListe, ecrirePeriode } from "./dates";

/** Espaces insécables du français : un « ? » ou un « » » ne passe jamais seul à la ligne. */
export const lierPonctuation = (texte: string) => texte.replaceAll(/ ([?!:;»])/g, "\u00a0$1").replaceAll('« ', "«\u00a0");

/** Mots affichés pour les valeurs de l'API. */

export const ROLES: Record<Role, string> = { employe: "Employé", manager: "Manager", rh: "Gestionnaire RH" };

export const TYPES_DEMANDE: Record<TypeDemande, string> = {
  conge: "Congé",
  teletravail: "Télétravail",
  formation: "Formation",
  attestation: "Attestation",
};

export const SOUS_TYPES: Record<SousType, string> = {
  annuel: "Congé annuel",
  exceptionnel: "Congé exceptionnel",
  sans_solde: "Congé sans solde",
  travail: "Attestation de travail",
  salaire: "Attestation de salaire",
};

export const STATUTS: Record<Statut, string> = {
  en_attente: "En attente",
  validee: "Validée",
  refusee: "Refusée",
  annulee: "Annulée",
};

export const MODALITES: Record<Modalite, string> = { distance: "À distance", presentiel: "En présentiel" };

export const ETATS_CONFIRMATION: Record<EtatConfirmation, string> = {
  en_attente: "En attente de votre réponse",
  acceptee: "Demande confirmée",
  refusee: "Demande abandonnée",
  remplacee: "Remplacée par la suite de la conversation",
};

export const TYPES_DOCUMENT: Record<string, string> = {
  politique: "Politique",
  regle: "Règle",
  procedure: "Procédure",
  guide: "Guide",
  note: "Note",
};

export const CATEGORIES_PERSONNEL = ["tous", "nouveaux salariés", "managers"];

export const OUTILS: Record<string, string> = {
  consulter_dossier_employe: "Dossier lu",
  rechercher_formations: "Formations cherchées",
  calculer_conges: "Jours calculés",
  verifier_demande_rh: "Règles contrôlées",
  creer_demande_rh: "Demande créée",
  rechercher_documents: "Documents consultés",
  comparer_dispositifs: "Dispositifs comparés",
};

/** Les mêmes outils, vus comme des actions, dans le contrôle de l'IA. */
export const ACTIONS_OUTILS: Record<string, string> = {
  consulter_dossier_employe: "Consulter le dossier",
  rechercher_formations: "Chercher une formation",
  calculer_conges: "Calculer les congés",
  verifier_demande_rh: "Vérifier une demande",
  creer_demande_rh: "Créer une demande",
  rechercher_documents: "Lire les documents",
  comparer_dispositifs: "Comparer deux dispositifs",
};

const RUBRIQUES: Record<string, string> = {
  contrat: "Contrat lu",
  soldes: "Solde lu",
  demandes: "Demandes lues",
  formations: "Formations suivies lues",
};

/** Nom d'une étape de l'assistant : « Solde lu » plutôt que « consulter_dossier_employe ». */
export function nommerEtape(outil: string, detail?: unknown): string {
  if (outil === "consulter_dossier_employe" && typeof detail === "string" && RUBRIQUES[detail]) return RUBRIQUES[detail];
  return OUTILS[outil] ?? outil;
}

export function nommerDemande(demande: Pick<Demande, "type" | "sous_type" | "session">): string {
  if (demande.session) return `Formation « ${demande.session.titre} »`;
  if (demande.sous_type) return SOUS_TYPES[demande.sous_type];
  return TYPES_DEMANDE[demande.type];
}

/** Les dates d'une demande : une période, ou chaque jour pour le télétravail. */
export function ecrireDates(type: TypeDemande, dates: string[]): string {
  if (!dates.length) return "sans date";
  if (type === "teletravail") return ecrireListe(dates);
  return ecrirePeriode(dates[0], dates.at(-1)!);
}

export function compter(nombre: number, singulier: string, pluriel = `${singulier}s`): string {
  return `${nombre.toLocaleString("fr-FR")} ${Math.abs(nombre) >= 2 ? pluriel : singulier}`;
}

/** Titre des pages de décision. */
export const annoncerAttente = (nombre: number) => (nombre ? compter(nombre, "demande attend.", "demandes attendent.") : "Tout est décidé.");

export function ecrireAnciennete(mois: number): string {
  const annees = Math.floor(mois / 12);
  const reste = mois % 12;
  const parties = [annees && compter(annees, "an"), (reste || !annees) && `${reste} mois`];
  return parties.filter(Boolean).join(" et ");
}

/** « Karim » pour « Karim Alaoui ». */
export const donnerPrenom = (nom: string) => nom.split(" ")[0];

/** Celui qui décide, avec sa préposition : « à Salma » ou « au service RH ». */
export const viserValidateur = (validateur: string) => (validateur === "Service RH" ? "au service RH" : `à ${donnerPrenom(validateur)}`);

/** « de Salma » ou « du service RH ». */
export const citerValidateur = (validateur: string) => (validateur === "Service RH" ? "du service RH" : `de ${donnerPrenom(validateur)}`);

export const majuscule = (texte: string) => texte.charAt(0).toUpperCase() + texte.slice(1);

export const ecrireSalaire = (montant: number) => `${montant.toLocaleString("fr-FR")} MAD par mois`;

export function ecrireDuree(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} s`;
}

// Ce que renvoient les outils. Tout est facultatif : un résultat inattendu ne doit pas casser la page.
type Donnees = {
  rubrique?: string;
  elements?: { solde?: number; type_contrat?: string }[];
  sessions?: unknown[];
  jours_decomptes?: number;
  solde_restant?: number;
  anomalies?: unknown[];
  numero?: string;
};

function resumerDossier({ rubrique, elements }: Donnees): string | undefined {
  if (!Array.isArray(elements)) return undefined;
  const premier = elements.at(0);
  if (rubrique === "soldes" && premier?.solde !== undefined) return compter(premier.solde, "jour de congé", "jours de congé");
  if (rubrique === "contrat" && premier?.type_contrat) return `Contrat ${premier.type_contrat}`;
  return elements.length ? compter(elements.length, "élément") : "Rien à signaler";
}

function resumerControle({ anomalies }: Donnees): string | undefined {
  if (!Array.isArray(anomalies)) return undefined;
  return anomalies.length ? compter(anomalies.length, "règle non respectée", "règles non respectées") : "Toutes les règles sont respectées";
}

const RESUMES: Record<string, ((donnees: Donnees) => string | undefined) | undefined> = {
  consulter_dossier_employe: resumerDossier,
  rechercher_formations: ({ sessions }) => (Array.isArray(sessions) ? compter(sessions.length, "session trouvée", "sessions trouvées") : undefined),
  calculer_conges: ({ jours_decomptes, solde_restant }) =>
    jours_decomptes === undefined ? undefined : `${compter(jours_decomptes, "jour ouvré", "jours ouvrés")}, il en restera ${solde_restant}`,
  verifier_demande_rh: resumerControle,
  creer_demande_rh: ({ numero }) => numero && `Demande ${numero}`,
};

/** Ce qu'un outil a trouvé, en quelques mots. Vide si le résultat n'a pas la forme attendue. */
export function resumerOutil(outil: string, resultat: Record<string, unknown>): string {
  const erreur = resultat.erreur as { message?: string } | undefined;
  if (erreur?.message) return erreur.message;
  const donnees: Donnees = resultat.donnees ?? {};
  return RESUMES[outil]?.(donnees) ?? "";
}

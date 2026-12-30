import metadonnees from "../../../corpus/metadonnees.json";
import regles from "../../../corpus/regles.json";
import type {
  Activite,
  Compte,
  DocumentRH,
  EntreeJournal,
  Message,
  Modalite,
  Role,
  SousType,
  Statut,
  TypeContrat,
  TypeDemande,
  Utilisateur,
} from "../api/types";
import { ajouterJours, aujourdhui, decalerMois, estWeekend, versDate } from "../outils/dates";

/**
 * Données fictives des fausses réponses, reprises de base/donnees_demo.py.
 * Elles servent seulement à travailler sur l'interface sans lancer les autres services.
 */

export type Employe = {
  id: number;
  nom: string;
  email: string;
  mot_de_passe: string;
  role: Role;
  actif: boolean;
  service_id: number;
  poste: string;
  type_contrat: TypeContrat;
  date_embauche: string;
  date_fin: string | null;
  salaire: number;
  solde: number;
};

export type LigneDemande = {
  id: number;
  employe_id: number;
  type: TypeDemande;
  sous_type: SousType | null;
  debut: string | null;
  fin: string | null;
  jours: string[];
  motif: string | null;
  statut: Statut;
  origine: string;
  creee_le: string;
  session_id: number | null;
  decision: { decision: Statut; commentaire: string | null; validateur: string; decidee_le: string } | null;
  attestation: { code: string; emise_le: string } | null;
};

export type LigneSession = {
  id: number;
  titre: string;
  competence: string;
  description: string;
  date_debut: string;
  date_fin: string;
  duree_jours: number;
  modalite: Modalite;
  places: number;
};

export type LigneConversation = {
  id: string;
  employe_id: number;
  titre: string;
  modifiee_le: string;
  messages: Message[];
};

export type Base = {
  jour: string;
  employes: Employe[];
  services: { id: number; nom: string; manager_id: number }[];
  sessions: LigneSession[];
  demandes: LigneDemande[];
  conversations: LigneConversation[];
  activites: (Activite & { employe_id: number })[];
  journal: EntreeJournal[];
  documents: DocumentRH[];
};

export const FERIES: Record<string, string> = Object.fromEntries(regles.jours_feries.map((f) => [f.date, f.nom]));

export const estTravaille = (jour: string) => !estWeekend(jour) && !(jour.slice(5) in FERIES);

const PERSONNES: [string, string, Role, number, string, TypeContrat, number, number, number][] = [
  // nom, adresse, rôle, service, poste, contrat, ancienneté en jours, salaire, solde
  ["Karim Alaoui", "karim", "employe", 1, "Chef de projet junior", "CDI", 1827, 14000, 12],
  ["Nadia Berrada", "nadia", "employe", 1, "Chargée d'études", "CDI", 1097, 12000, 10],
  ["Mehdi Chraibi", "mehdi", "employe", 1, "Développeur", "CDI", 62, 11000, 3],
  ["Salma Bennani", "manager", "manager", 1, "Responsable projets", "CDI", 2557, 22000, 15],
  ["Hind Tazi", "rh", "rh", 2, "Gestionnaire RH", "CDI", 2192, 16000, 15],
  ["Omar Idrissi", "omar", "employe", 1, "Testeur logiciel", "CDD", 732, 10000, 8],
  ["Rachid Lahlou", "rachid", "manager", 2, "Responsable administratif", "CDI", 3288, 21000, 17],
  ["Imane Ziani", "imane", "rh", 2, "Gestionnaire RH", "CDI", 770, 15000, 11],
  ["Younes Kabbaj", "younes", "employe", 2, "Comptable", "CDI", 1550, 13000, 14],
  ["Sara Filali", "sara", "employe", 2, "Assistante de direction", "CDD", 240, 9000, 7],
  ["Leila Mansouri", "leila", "manager", 3, "Responsable commerciale", "CDI", 2922, 23000, 13],
  ["Amine Benjelloun", "amine", "employe", 3, "Commercial", "CDI", 425, 11500, 9],
  ["Kenza Amrani", "kenza", "employe", 3, "Chargée de clientèle", "CDI", 1245, 12500, 16],
  ["Hamza Naciri", "hamza", "employe", 3, "Commercial", "CDI", 930, 11800, 6],
  ["Zineb Ouazzani", "zineb", "employe", 3, "Chargée de marketing", "CDI", 2270, 14500, 18],
];

// titre, compétence, mois à venir, jour du mois, durée, modalité, places, description
const SESSIONS: [string, string, number, number, number, Modalite, number, string][] = [
  ["Python pour débuter", "Programmation", 2, 5, 2, "distance", 6, "Les bases du langage, avec des exercices courts."],
  ["Python avancé", "Programmation", 2, 12, 4, "distance", 5, "Objets, tests et organisation d'un projet."],
  ["Analyse de données avec Power BI", "Analyse", 1, 4, 3, "distance", 4, "Importer des données, créer des mesures et un tableau de bord."],
  ["Analyse de données avec Excel", "Analyse", 1, 15, 2, "distance", 8, "Tableaux croisés, graphiques et nettoyage des données."],
  ["Gestion de projet agile", "Organisation", 0, 0, 2, "presentiel", 4, "Découper le travail, prioriser et animer une équipe."],
  ["Communication en équipe", "Communication", 1, 10, 1, "presentiel", 2, "Écouter, reformuler et donner un retour utile."],
  ["Prise de parole en public", "Communication", 2, 18, 2, "presentiel", 10, "Préparer un message clair et gérer son stress."],
  ["Anglais professionnel", "Langues", 3, 1, 5, "distance", 12, "Réunions, courriels et présentations en anglais."],
  ["Cybersécurité au quotidien", "Informatique", 1, 20, 1, "distance", 20, "Reconnaître un message piégé et protéger ses comptes."],
  ["Négociation commerciale", "Vente", 2, 20, 3, "presentiel", 8, "Préparer un entretien et défendre son prix."],
  ["Gestion du temps et des priorités", "Organisation", 3, 10, 1, "distance", 15, "Planifier sa semaine et limiter les interruptions."],
  ["Droit du travail pour managers", "Management", 4, 5, 2, "presentiel", 6, "Les bases utiles pour encadrer une équipe."],
];

// employé, type, sous-type, début (jours après aujourd'hui), jours travaillés, statut, motif, commentaire
const DEMANDES: [number, TypeDemande, SousType | null, number | null, number, Statut, string | null, string][] = [
  [1, "conge", "annuel", -150, 5, "validee", "Vacances d'été", "Bonnes vacances !"],
  [1, "teletravail", null, 9, 1, "validee", null, ""],
  [1, "attestation", "travail", null, 0, "validee", "Dossier de location", ""],
  [2, "conge", "annuel", -90, 3, "validee", null, ""],
  [2, "conge", "annuel", -40, 2, "refusee", null, "Livraison du projet cette semaine-là."],
  [3, "attestation", "travail", null, 0, "en_attente", "Ouverture d'un compte bancaire", ""],
  [6, "conge", "annuel", 24, 3, "en_attente", "Voyage en famille", ""],
  [6, "teletravail", null, 11, 2, "en_attente", null, ""],
  [4, "conge", "annuel", 30, 5, "en_attente", null, ""],
  [8, "conge", "annuel", 40, 2, "en_attente", null, ""],
  [9, "conge", "annuel", 25, 4, "en_attente", null, ""],
  [9, "conge", "exceptionnel", -60, 3, "validee", "Déménagement", "Justificatif reçu."],
  [10, "teletravail", null, 13, 1, "refusee", null, "Réunion d'équipe sur place ce jour-là."],
  [12, "conge", "sans_solde", 50, 10, "en_attente", "Projet personnel", ""],
  [12, "conge", "annuel", 20, 2, "annulee", null, ""],
  [13, "conge", "annuel", 22, 5, "validee", null, "D'accord, Zineb assure le suivi."],
  [15, "conge", "annuel", 24, 3, "en_attente", null, ""],
];
const INSCRIPTIONS: [number, number, Statut][] = [
  [10, 6, "validee"],
  [14, 6, "en_attente"],
  [11, 9, "validee"],
];

/** Avance de jour travaillé en jour travaillé. */
function prendreJours(debut: string, nombre: number): string[] {
  const jours: string[] = [];
  let jour = debut;
  while (jours.length < nombre) {
    if (estTravaille(jour)) jours.push(jour);
    jour = ajouterJours(jour, 1);
  }
  return jours;
}

function placerSession(mois: number, jour: number, duree: number): [string, string] {
  if (mois === 0) {
    const jours = prendreJours(ajouterJours(aujourdhui(), 1), duree);
    return [jours[0], jours[duree - 1]];
  }
  let debut = `${decalerMois(aujourdhui().slice(0, 7), mois)}-${String(jour).padStart(2, "0")}`;
  while (versDate(debut).getDay() !== 1) debut = ajouterJours(debut, 1);
  // Les jours doivent se suivre : la session ne traverse ni week-end ni jour férié.
  while (prendreJours(debut, duree)[duree - 1] !== ajouterJours(debut, duree - 1)) debut = ajouterJours(debut, 1);
  return [debut, ajouterJours(debut, duree - 1)];
}

/** Crée une base neuve, avec des dates calculées à partir d'aujourd'hui. */
export function creerBase(): Base {
  const jour = aujourdhui();
  const employes: Employe[] = PERSONNES.map(
    ([nom, adresse, role, service_id, poste, type_contrat, anciennete, salaire, solde], n) => ({
      id: n + 1,
      nom,
      email: `${adresse}@talentdesk.test`,
      mot_de_passe: "TalentDesk2026",
      role,
      actif: true,
      service_id,
      poste,
      type_contrat,
      date_embauche: ajouterJours(jour, -anciennete),
      date_fin: type_contrat === "CDD" ? ajouterJours(jour, 180) : null,
      salaire,
      solde,
    }),
  );
  const services = [
    { id: 1, nom: "Projets", manager_id: 4 },
    { id: 2, nom: "Administration", manager_id: 7 },
    { id: 3, nom: "Commercial", manager_id: 11 },
  ];
  const sessions: LigneSession[] = SESSIONS.map(
    ([titre, competence, mois, jourMois, duree_jours, modalite, places, description], n) => {
      const [date_debut, date_fin] = placerSession(mois, jourMois, duree_jours);
      return { id: n + 1, titre, competence, description, date_debut, date_fin, duree_jours, modalite, places };
    },
  );

  const demandes: LigneDemande[] = [];
  function ajouter(ligne: Partial<LigneDemande> & Pick<LigneDemande, "employe_id" | "type" | "statut">, commentaire = "") {
    const jours = ligne.jours ?? [];
    const passe = jours.length > 0 && jours[0] < jour;
    const creee = ajouterJours(passe ? jours[0] : jour, passe ? -20 : -4);
    const id = demandes.length + 1;
    const employe = employes[ligne.employe_id - 1];
    const parLeRh = ligne.type === "attestation" || employe.role !== "employe";
    const validateur = parLeRh ? "Service RH" : `${employes[services[employe.service_id - 1].manager_id - 1].nom} (manager)`;
    const decidee_le = `${ajouterJours(creee, 1)}T11:30:00`;
    const decidee = ligne.statut === "validee" || ligne.statut === "refusee";
    demandes.push({
      id,
      sous_type: null,
      motif: null,
      session_id: null,
      jours,
      debut: jours[0] ?? null,
      fin: jours.at(-1) ?? null,
      origine: "formulaire",
      creee_le: `${creee}T09:30:00`,
      decision: decidee ? { decision: ligne.statut, commentaire: commentaire || null, validateur, decidee_le } : null,
      attestation:
        ligne.type === "attestation" && ligne.statut === "validee"
          ? { code: `DEMO${String(id).padStart(6, "0")}`, emise_le: decidee_le }
          : null,
      ...ligne,
    });
  }
  for (const [employe_id, type, sous_type, decalage, nombre, statut, motif, commentaire] of DEMANDES) {
    const jours = decalage === null ? [] : prendreJours(ajouterJours(jour, decalage), nombre);
    ajouter({ employe_id, type, sous_type, jours, statut, motif }, commentaire);
  }
  for (const [employe_id, session_id, statut] of INSCRIPTIONS) {
    const session = sessions[session_id - 1];
    ajouter({ employe_id, type: "formation", session_id, jours: prendreJours(session.date_debut, session.duree_jours), statut });
  }

  const documents = metadonnees
    .filter((fiche) => fiche.code !== "TEST-NOTE")
    .map(({ source: _source, fichier: _fichier, ...fiche }) => ({
      ...fiche,
      importe_par: null,
      importe_le: null,
      en_vigueur: !metadonnees.some((autre) => autre.code === fiche.code && autre.version > fiche.version),
    }));

  return { jour, employes, services, sessions, demandes, conversations: [], activites: [], journal: [], documents };
}

export const decrireUtilisateur = (base: Base, employe: Employe): Utilisateur => ({
  employe_id: employe.id,
  nom: employe.nom,
  email: employe.email,
  role: employe.role,
  service: base.services.find((s) => s.id === employe.service_id)!.nom,
  poste: employe.poste,
});

export const decrireCompte = (base: Base, employe: Employe): Compte => ({ ...decrireUtilisateur(base, employe), actif: employe.actif });

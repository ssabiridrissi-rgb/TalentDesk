/** Formats échangés avec le backend. Ils suivent docs/API.md : changer d'abord ce fichier-là. */

export type Role = "employe" | "manager" | "rh";
export type TypeDemande = "conge" | "teletravail" | "formation" | "attestation";
export type SousType = "annuel" | "exceptionnel" | "sans_solde" | "travail" | "salaire";
export type Statut = "en_attente" | "validee" | "refusee" | "annulee";
export type Modalite = "distance" | "presentiel";
export type TypeContrat = "CDI" | "CDD";

export type Utilisateur = {
  employe_id: number;
  nom: string;
  email: string;
  role: Role;
  service: string;
  poste: string;
};

export type Demande = {
  id: number;
  numero: string;
  type: TypeDemande;
  sous_type: SousType | null;
  dates: string[];
  nombre_jours: number;
  motif: string | null;
  statut: Statut;
  origine: string;
  creee_le: string;
  validateur: string;
  annulable: boolean;
  session: { id: number; titre: string } | null;
  decision: { decision: Statut; commentaire: string | null; validateur: string; decidee_le: string } | null;
  attestation: { code: string; emise_le: string } | null;
};

export type Absent = { nom: string; type: TypeDemande; statut: Statut; dates: string[] };
export type DemandeEquipe = Demande & {
  employe: { id: number; nom: string; service: string };
  absents: Absent[];
};

export type SessionFormation = {
  id: number;
  titre: string;
  competence: string;
  description: string;
  date_debut: string;
  date_fin: string;
  duree_jours: number;
  modalite: Modalite;
  places: number;
  places_restantes: number;
  deja_demandee: boolean;
};
export type SaisieSession = Omit<SessionFormation, "id" | "duree_jours" | "places_restantes" | "deja_demandee">;

export type Solde = { type_conge: string; solde: number; en_attente: number; disponible: number };
export type Contrat = {
  type_contrat: TypeContrat;
  date_embauche: string;
  date_fin: string | null;
  poste: string;
  service: string;
  service_id: number;
  salaire: number;
  anciennete_mois: number;
  manager: string | null;
};
export type Dossier = { utilisateur: Utilisateur; contrat: Contrat; soldes: Solde[] };
export type DossierRH = Dossier & { demandes: Demande[]; actif: boolean };

export type TableauDeBord = {
  soldes: Solde[];
  prochaines_absences: Demande[];
  demandes_en_cours: Demande[];
  formations: Demande[];
  a_valider: number;
};

export type Ferie = { date: string; nom: string };
export type Calendrier = { feries: Ferie[]; absences: Demande[] };
export type CalendrierEquipe = {
  feries: Ferie[];
  employes: { id: number; nom: string; absences: { type: TypeDemande; statut: Statut; jours: string[] }[] }[];
};

export type Saisie = {
  type: TypeDemande;
  sous_type?: SousType;
  dates: string[];
  motif?: string;
  session_id?: number;
};
export type Anomalie = { code: string; message: string };
export type Etude = { nombre_jours: number; solde_restant: number; validateur: string; anomalies: Anomalie[] };

export type VerificationAttestation = { valide: boolean; type: string; emise_le: string; nom: string };

// --- Assistant ---

export type Source = { document: string; section: string; version: number; date_effet: string; extrait: string };
export type AppelOutil = {
  nom: string;
  parametres: Record<string, unknown>;
  resultat: Record<string, unknown>;
  succes: boolean;
};
export type Confirmation = {
  id: string;
  type: TypeDemande;
  dates: string[];
  nombre_jours: number;
  solde_restant: number;
  motif: string | null;
  validateur: string;
};
export type EtatConfirmation = "en_attente" | "acceptee" | "refusee" | "remplacee";
export type Message = {
  id: number;
  auteur: "employe" | "assistant";
  texte: string;
  sources: Source[];
  outils: AppelOutil[];
  confirmation: Confirmation | null;
  confirmation_etat: EtatConfirmation | null;
  duree_ms: number | null;
  cree_le: string;
};
export type ResumeConversation = { id: string; titre: string; modifiee_le: string };
export type Conversation = { id: string; titre: string; messages: Message[] };
export type ReponseAssistant = { conversation_id: string; message: Message };
export type Activite = {
  id: number;
  outil: string;
  detail: string | null;
  succes: boolean;
  code_erreur: string | null;
  duree_ms: number;
  appele_le: string;
};

// --- Gestion RH ---

export type LigneEmploye = { utilisateur: Utilisateur; actif: boolean; type_contrat: TypeContrat; solde: number };
export type Service = { id: number; nom: string; manager: string | null };
export type Compte = Utilisateur & { actif: boolean };
export type SaisieDossier = {
  poste: string;
  service_id: number;
  type_contrat: TypeContrat;
  date_fin?: string;
  salaire: number;
  solde: number;
};
export type SaisieCompte = SaisieDossier & {
  prenom: string;
  nom: string;
  email: string;
  mot_de_passe: string;
  role: Role;
  date_embauche: string;
};
export type EntreeJournal = {
  id: number;
  employe: { id: number; nom: string; service: string };
  outil: string;
  parametres: Record<string, unknown>;
  resultat: Record<string, unknown>;
  succes: boolean;
  cree_le: string;
};
export type Statistiques = {
  reponses: number;
  duree_mediane_ms: number | null;
  appels: number;
  taux_succes: number | null;
  par_outil: { outil: string; appels: number; echecs: number }[];
  par_erreur: { code: string; nombre: number }[];
};
export type DocumentRH = {
  code: string;
  titre: string;
  type_document: string;
  categorie_personnel: string;
  version: number;
  date_effet: string;
  en_vigueur: boolean;
  importe_par: string | null;
  importe_le: string | null;
};
export type Sante = {
  service_ia: { disponible: boolean };
  modele: { nom: string; disponible: boolean } | null;
  index: { disponible: boolean; fragments: number } | null;
  mcp: { disponible: boolean; outils: string[] } | null;
};

import type { AppelOutil, Demande, DemandeEquipe, DocumentRH, Dossier, Message, Saisie, SessionFormation } from "../api/types";
import { ajouterJours, aujourdhui, decalerMois, listerPeriode } from "../outils/dates";
import { lireChamp } from "../outils/formulaires";
import { creerMessage, repondreConfirmation, repondreMessage } from "./assistant";
import { type Base, creerBase, decrireCompte, decrireUtilisateur, type Employe, estTravaille, FERIES, type LigneDemande, type LigneSession } from "./donnees";
import {
  annuler,
  creer,
  decider,
  ErreurSimulee,
  estActive,
  joursEnAttente,
  maintenant,
  moisComplets,
  nommerValidateur,
  peutDecider,
  placesRestantes,
  refuserAnnulation,
  verifier,
} from "./regles";

/**
 * Faux backend, dans le navigateur : il répond comme docs/API.md le demande.
 * Il n'est jamais chargé quand VITE_MODE_SIMULATION vaut false.
 */

const CLE_BASE = "talentdesk.simulation";
const STATUTS_HTTP: Record<string, number> = {
  NON_CONNECTE: 401,
  NON_AUTORISE: 403,
  INTROUVABLE: 404,
  DEMANDE_DEJA_TRAITEE: 409,
  DOCUMENT_EXISTANT: 409,
  EMAIL_EXISTANT: 409,
  IA_INDISPONIBLE: 503,
};

let base = lireBase();

/** Reprend la base gardée dans l'onglet. Elle est refaite chaque jour, car ses dates partent d'aujourd'hui. */
function lireBase(): Base {
  const gardee = sessionStorage.getItem(CLE_BASE);
  const lue = gardee ? (JSON.parse(gardee) as Base) : null;
  return lue?.jour === aujourdhui() ? lue : creerBase();
}

const attendre = (ms: number) => new Promise((suite) => setTimeout(suite, ms));

// --- Mise au format de l'API ---

function decrireDemande(demande: LigneDemande): Demande {
  const employe = trouverEmploye(demande.employe_id);
  const session = base.sessions.find((s) => s.id === demande.session_id);
  const periode = demande.debut && demande.fin ? [demande.debut, demande.fin] : [];
  const dates = demande.type === "teletravail" ? demande.jours : periode;
  return {
    id: demande.id,
    numero: `DEM-${String(demande.id).padStart(4, "0")}`,
    type: demande.type,
    sous_type: demande.sous_type,
    dates,
    nombre_jours: demande.jours.length,
    motif: demande.motif,
    statut: demande.statut,
    origine: demande.origine,
    creee_le: demande.creee_le,
    validateur: nommerValidateur(base, employe, demande.type),
    annulable: refuserAnnulation(demande) === null,
    session: session ? { id: session.id, titre: session.titre } : null,
    decision: demande.decision,
    attestation: demande.attestation,
  };
}

function decrirePourEquipe(demande: LigneDemande): DemandeEquipe {
  const employe = trouverEmploye(demande.employe_id);
  const absents = base.demandes
    .filter((d) => d.employe_id !== employe.id && estActive(d) && ["conge", "formation"].includes(d.type))
    .filter((d) => trouverEmploye(d.employe_id).service_id === employe.service_id && d.jours.some((j) => demande.jours.includes(j)))
    .map((d) => ({ nom: trouverEmploye(d.employe_id).nom, type: d.type, statut: d.statut, dates: [d.debut!, d.fin!] }));
  return {
    ...decrireDemande(demande),
    employe: { id: employe.id, nom: employe.nom, service: nommerService(employe) },
    absents: demande.jours.length ? absents : [],
  };
}

function decrireSession(session: LigneSession, employe: Employe): SessionFormation {
  return {
    ...session,
    places_restantes: placesRestantes(base, session.id),
    deja_demandee: base.demandes.some((d) => d.session_id === session.id && d.employe_id === employe.id && estActive(d)),
  };
}

function decrireDossier(employe: Employe): Dossier {
  const service = base.services.find((s) => s.id === employe.service_id)!;
  const en_attente = joursEnAttente(base, employe);
  return {
    utilisateur: utilisateurPublic(employe),
    contrat: {
      type_contrat: employe.type_contrat,
      date_embauche: employe.date_embauche,
      date_fin: employe.date_fin,
      poste: employe.poste,
      service: service.nom,
      service_id: service.id,
      salaire: employe.salaire,
      anciennete_mois: moisComplets(employe.date_embauche),
      manager: service.manager_id === employe.id ? null : trouverEmploye(service.manager_id).nom,
    },
    soldes: [{ type_conge: "annuel", solde: employe.solde, en_attente, disponible: employe.solde - en_attente }],
  };
}

const utilisateurPublic = (employe: Employe) => decrireUtilisateur(base, employe);

function trouverEmploye(id: number): Employe {
  const employe = base.employes.find((e) => e.id === id);
  if (!employe) throw new ErreurSimulee("INTROUVABLE", "Cet employé n'existe pas.");
  return employe;
}

function trouverDemande(id: number): LigneDemande {
  const demande = base.demandes.find((d) => d.id === id);
  if (!demande) throw new ErreurSimulee("INTROUVABLE", "Cette demande n'existe pas.");
  return demande;
}

const nommerService = (employe: Employe) => base.services.find((s) => s.id === employe.service_id)!.nom;

const parDate = (a: LigneDemande, b: LigneDemande) => b.creee_le.localeCompare(a.creee_le) || b.id - a.id;

const listerFeries = (debut: string, fin: string) =>
  listerPeriode(debut, fin)
    .filter((jour) => jour.slice(5) in FERIES)
    .map((date) => ({ date, nom: FERIES[date.slice(5)] }));

// --- Routes ---

type Requete = {
  employe: Employe;
  /** Morceaux variables de l'adresse : ["21"] pour /api/demandes/21/annuler. */
  ids: string[];
  filtres: URLSearchParams;
  corps: any;
};
type Route = [methode: string, adresse: RegExp, action: (requete: Requete) => unknown, options?: { rh?: boolean; statut?: number }];

const RH = { rh: true };

function filtrerDemandes(demandes: LigneDemande[], filtres: URLSearchParams): LigneDemande[] {
  const [statut, type] = [filtres.get("statut"), filtres.get("type")];
  return demandes.filter((d) => (!statut || d.statut === statut) && (!type || d.type === type)).sort(parDate);
}

const demandesDe = (employe: Employe) => base.demandes.filter((d) => d.employe_id === employe.id);

const ROUTES: Route[] = [
  ["GET", /^\/api\/moi$/, ({ employe }) => ({ utilisateur: utilisateurPublic(employe) })],
  ["GET", /^\/api\/dossier$/, ({ employe }) => decrireDossier(employe)],
  [
    "GET",
    /^\/api\/tableau-de-bord$/,
    ({ employe }) => {
      const demandes = demandesDe(employe);
      const absences = demandes.filter((d) => ["conge", "teletravail"].includes(d.type) && d.statut === "validee" && d.fin! >= aujourdhui());
      absences.sort((a, b) => a.debut!.localeCompare(b.debut!));
      return {
        soldes: decrireDossier(employe).soldes,
        prochaines_absences: absences.map(decrireDemande),
        demandes_en_cours: demandes.filter((d) => d.statut === "en_attente").sort(parDate).map(decrireDemande),
        formations: demandes.filter((d) => d.type === "formation").sort(parDate).map(decrireDemande),
        a_valider: base.demandes.filter((d) => d.statut === "en_attente" && peutDecider(base, employe, d)).length,
      };
    },
  ],
  [
    "GET",
    /^\/api\/formations$/,
    ({ employe, filtres }) => {
      const simplifier = (texte: string) => texte.normalize("NFD").replaceAll(/\p{Mn}/gu, "").toLowerCase();
      const mots = simplifier(filtres.get("competence") ?? "").split(/\s+/);
      const duree = Number(filtres.get("duree_max_jours") ?? Infinity);
      const sessions = base.sessions
        .filter((s) => s.date_debut > aujourdhui() && s.duree_jours <= duree)
        .filter((s) => !filtres.get("modalite") || s.modalite === filtres.get("modalite"))
        .filter((s) => s.date_fin >= (filtres.get("date_debut") ?? "") && s.date_debut <= (filtres.get("date_fin") ?? "9999"))
        .filter((s) => mots.every((mot) => simplifier(`${s.titre} ${s.competence}`).includes(mot)))
        .sort((a, b) => a.date_debut.localeCompare(b.date_debut));
      return { sessions: sessions.map((s) => decrireSession(s, employe)) };
    },
  ],
  [
    "GET",
    /^\/api\/calendrier$/,
    ({ employe, filtres }) => {
      const mois = aujourdhui().slice(0, 7);
      const debut = filtres.get("date_debut") ?? `${mois}-01`;
      const fin = filtres.get("date_fin") ?? ajouterJours(`${decalerMois(mois, 12)}-01`, -1);
      const absences = demandesDe(employe).filter((d) => estActive(d) && d.debut && d.debut <= fin && d.fin! >= debut);
      return { feries: listerFeries(debut, fin), absences: absences.map(decrireDemande) };
    },
  ],
  ["GET", /^\/api\/demandes$/, ({ employe, filtres }) => ({ demandes: filtrerDemandes(demandesDe(employe), filtres).map(decrireDemande) })],
  [
    "POST",
    /^\/api\/demandes\/verifier$/,
    ({ employe, corps }) => verifier(base, employe, corps as Saisie),
  ],
  ["POST", /^\/api\/demandes$/, ({ employe, corps }) => ({ demande: decrireDemande(creer(base, employe, corps, "formulaire")) }), { statut: 201 }],
  [
    "POST",
    /^\/api\/demandes\/(\d+)\/annuler$/,
    ({ employe, ids }) => {
      const demande = trouverDemande(Number(ids[0]));
      if (demande.employe_id !== employe.id) throw new ErreurSimulee("INTROUVABLE", "Cette demande n'existe pas.");
      annuler(base, demande);
      return { demande: decrireDemande(demande) };
    },
  ],
  [
    "GET",
    /^\/api\/demandes\/(\d+)\/attestation\.pdf$/,
    ({ employe, ids }) => {
      const demande = trouverDemande(Number(ids[0]));
      if (demande.employe_id !== employe.id || !demande.attestation) throw new ErreurSimulee("INTROUVABLE", "Cette attestation n'existe pas.");
      return creerPdf(`Attestation simulee ${demande.attestation.code}`);
    },
  ],
  [
    "GET",
    /^\/api\/equipe\/demandes$/,
    ({ employe, filtres }) => ({
      demandes: filtrerDemandes(base.demandes.filter((d) => d.statut !== "annulee" && peutDecider(base, employe, d)), filtres).map(decrirePourEquipe),
    }),
  ],
  [
    "POST",
    /^\/api\/demandes\/(\d+)\/decision$/,
    ({ employe, ids, corps }) => {
      const demande = trouverDemande(Number(ids[0]));
      decider(base, employe, demande, corps.decision, corps.commentaire ?? "");
      return { demande: decrirePourEquipe(demande) };
    },
  ],
  [
    "GET",
    /^\/api\/equipe\/calendrier$/,
    ({ employe, filtres }) => {
      if (employe.role === "employe") throw new ErreurSimulee("NON_AUTORISE", "Cette page est réservée aux managers et au service RH.");
      const [debut, fin] = [filtres.get("date_debut")!, filtres.get("date_fin")!];
      const visibles = base.employes.filter((e) => e.actif && (employe.role === "rh" || e.service_id === employe.service_id));
      return {
        feries: listerFeries(debut, fin),
        employes: visibles.map((e) => ({
          id: e.id,
          nom: e.nom,
          absences: demandesDe(e)
            .filter((d) => estActive(d))
            .map((d) => ({ type: d.type, statut: d.statut, jours: d.jours.filter((j) => j >= debut && j <= fin) }))
            .filter((a) => a.jours.length),
        })),
      };
    },
  ],

  // --- Assistant ---
  [
    "GET",
    /^\/api\/conversations$/,
    ({ employe }) => ({
      conversations: base.conversations
        .filter((c) => c.employe_id === employe.id)
        .sort((a, b) => b.modifiee_le.localeCompare(a.modifiee_le))
        .map(({ id, titre, modifiee_le }) => ({ id, titre, modifiee_le })),
    }),
  ],
  [
    "GET",
    /^\/api\/conversations\/([\w-]+)$/,
    ({ employe, ids }) => {
      const { id, titre, messages } = trouverConversation(employe, ids[0]);
      return { id, titre, messages };
    },
  ],
  ["POST", /^\/api\/assistant\/messages$/, ({ employe, corps }) => envoyerMessage(employe, corps.conversation_id, corps.message)],
  ["POST", /^\/api\/assistant\/confirmations$/, ({ employe, corps }) => confirmer(employe, corps.conversation_id, corps.confirmation_id, corps.accepte)],
  [
    "GET",
    /^\/api\/assistant\/activite$/,
    ({ employe, filtres }) => {
      const appels = base.activites.filter((a) => a.employe_id === employe.id).map(({ employe_id: _id, ...appel }) => appel);
      const apres = filtres.get("apres");
      return { appels: apres === null ? appels.slice(-50) : appels.filter((a) => a.id > Number(apres)) };
    },
  ],

  // --- Gestion RH ---
  [
    "GET",
    /^\/api\/employes$/,
    ({ filtres }) => {
      const recherche = (filtres.get("recherche") ?? "").toLowerCase();
      const service = filtres.get("service_id");
      return {
        employes: base.employes
          .filter((e) => `${e.nom} ${e.poste} ${e.email}`.toLowerCase().includes(recherche) && (!service || e.service_id === Number(service)))
          .map((e) => ({ utilisateur: utilisateurPublic(e), actif: e.actif, type_contrat: e.type_contrat, solde: e.solde })),
      };
    },
    RH,
  ],
  [
    "GET",
    /^\/api\/employes\/(\d+)$/,
    ({ ids }) => {
      const employe = trouverEmploye(Number(ids[0]));
      return { ...decrireDossier(employe), actif: employe.actif, demandes: demandesDe(employe).sort(parDate).map(decrireDemande) };
    },
    RH,
  ],
  [
    "PUT",
    /^\/api\/employes\/(\d+)$/,
    ({ employe: auteur, ids, corps }) => {
      const employe = trouverEmploye(Number(ids[0]));
      if (employe.id === auteur.id) throw new ErreurSimulee("NON_AUTORISE", "Vous ne pouvez pas modifier votre propre dossier.");
      Object.assign(employe, corps, { date_fin: corps.type_contrat === "CDD" ? corps.date_fin : null });
      return { ...decrireDossier(employe), actif: employe.actif, demandes: demandesDe(employe).sort(parDate).map(decrireDemande) };
    },
    RH,
  ],
  [
    "GET",
    /^\/api\/services$/,
    () => ({ services: base.services.map((s) => ({ id: s.id, nom: s.nom, manager: trouverEmploye(s.manager_id).nom })) }),
    RH,
  ],
  ["GET", /^\/api\/demandes\/toutes$/, ({ filtres }) => ({ demandes: filtrerDemandes([...base.demandes], filtres).map(decrirePourEquipe) }), RH],
  ["POST", /^\/api\/formations$/, ({ employe, corps }) => ({ session: decrireSession(garderSession(corps), employe) }), { rh: true, statut: 201 }],
  ["PUT", /^\/api\/formations\/(\d+)$/, ({ employe, ids, corps }) => ({ session: decrireSession(garderSession(corps, Number(ids[0])), employe) }), RH],
  ["GET", /^\/api\/utilisateurs$/, () => ({ utilisateurs: base.employes.map((e) => decrireCompte(base, e)) }), RH],
  [
    "POST",
    /^\/api\/utilisateurs$/,
    ({ corps }) => {
      if (base.employes.some((e) => e.email === corps.email)) throw new ErreurSimulee("EMAIL_EXISTANT", "Un compte existe déjà avec cette adresse.");
      const { prenom, nom, ...reste } = corps;
      const employe: Employe = { ...reste, id: base.employes.length + 1, nom: `${prenom} ${nom}`, actif: true, date_fin: corps.date_fin ?? null };
      base.employes.push(employe);
      return { utilisateur: decrireCompte(base, employe) };
    },
    { rh: true, statut: 201 },
  ],
  [
    "PUT",
    /^\/api\/utilisateurs\/(\d+)$/,
    ({ employe: auteur, ids, corps }) => {
      const employe = trouverEmploye(Number(ids[0]));
      if (employe.id === auteur.id && (corps.role || corps.actif === false))
        throw new ErreurSimulee("NON_AUTORISE", "Vous ne pouvez pas modifier votre propre compte.");
      Object.assign(employe, corps);
      return { utilisateur: decrireCompte(base, employe) };
    },
    RH,
  ],
  [
    "GET",
    /^\/api\/journal$/,
    ({ filtres }) => {
      const [outil, succes, page] = [filtres.get("outil"), filtres.get("succes"), Number(filtres.get("page") ?? 1)];
      const entrees = base.journal.filter((e) => (!outil || e.outil === outil) && (!succes || String(e.succes) === succes)).reverse();
      return { entrees: entrees.slice((page - 1) * 20, page * 20), total: entrees.length };
    },
    RH,
  ],
  [
    "GET",
    /^\/api\/journal\/statistiques$/,
    () => {
      const compter = (cles: string[]) => cles.reduce<Record<string, number>>((n, cle) => ({ ...n, [cle]: (n[cle] ?? 0) + 1 }), {});
      const durees = base.conversations.flatMap((c) => c.messages).flatMap((m) => m.duree_ms ?? []).sort((a, b) => a - b);
      const echecs = base.activites.filter((a) => !a.succes);
      return {
        reponses: base.conversations.flatMap((c) => c.messages).filter((m) => m.auteur === "assistant").length,
        duree_mediane_ms: durees.length ? durees[Math.floor(durees.length / 2)] : null,
        appels: base.activites.length,
        taux_succes: base.activites.length ? 1 - echecs.length / base.activites.length : null,
        par_outil: Object.entries(compter(base.activites.map((a) => a.outil))).map(([outil, appels]) => ({
          outil,
          appels,
          echecs: echecs.filter((a) => a.outil === outil).length,
        })),
        par_erreur: Object.entries(compter(echecs.map((a) => a.code_erreur!))).map(([code, nombre]) => ({ code, nombre })),
      };
    },
    RH,
  ],
  ["GET", /^\/api\/documents$/, () => ({ documents: base.documents }), RH],
  ["POST", /^\/api\/documents$/, ({ employe, corps }) => ({ document: importerDocument(corps as FormData, employe), documents: base.documents.length, fragments: 99 }), RH],
  ["POST", /^\/api\/documents\/reindexer$/, () => attendre(800).then(() => ({ documents: base.documents.length, fragments: 99 })), RH],
  [
    "GET",
    /^\/api\/sante$/,
    () => ({
      service_ia: { disponible: true },
      modele: { nom: "qwen3.5:9b (simulé)", disponible: true },
      index: { disponible: true, fragments: 99 },
      mcp: {
        disponible: true,
        outils: ["calculer_conges", "consulter_dossier_employe", "creer_demande_rh", "rechercher_formations", "verifier_demande_rh"],
      },
    }),
    RH,
  ],
];

function garderSession(corps: Omit<LigneSession, "id" | "duree_jours">, id?: number): LigneSession {
  const jours = listerPeriode(corps.date_debut, corps.date_fin).filter(estTravaille);
  if (!jours.length) throw new ErreurSimulee("DATES_INVALIDES", "Cette période ne contient aucun jour travaillé.");
  const existante = base.sessions.find((s) => s.id === id);
  if (existante) {
    const prises = existante.places - placesRestantes(base, existante.id);
    if (prises && (existante.date_debut !== corps.date_debut || existante.date_fin !== corps.date_fin))
      throw new ErreurSimulee("REQUETE_INVALIDE", "Des employés ont déjà demandé cette session : ses dates ne changent plus.");
    if (corps.places < prises) throw new ErreurSimulee("REQUETE_INVALIDE", `${prises} places sont déjà prises.`);
    return Object.assign(existante, corps, { duree_jours: jours.length });
  }
  const session = { ...corps, id: base.sessions.length + 1, duree_jours: jours.length };
  base.sessions.push(session);
  return session;
}

function importerDocument(formulaire: FormData, auteur: Employe): DocumentRH {
  const lire = (champ: string) => lireChamp(formulaire, champ);
  const fichier = formulaire.get("fichier") as File;
  if (!/\.(pdf|docx|txt)$/i.test(fichier.name)) throw new ErreurSimulee("DOCUMENT_INVALIDE", "Formats acceptés : PDF, DOCX, TXT.");
  const versions = base.documents.filter((d) => d.code === lire("code") || d.titre.toLowerCase() === lire("titre").toLowerCase());
  if (versions.length && lire("remplacer") !== "true")
    throw new ErreurSimulee("DOCUMENT_EXISTANT", `« ${versions[0].titre} » existe déjà. Confirmez pour ajouter cette version.`);
  const version = Number(lire("version"));
  if (versions.some((d) => d.version >= version))
    throw new ErreurSimulee("DOCUMENT_INVALIDE", "La version doit être plus grande que celle du document présent.");
  const en_vigueur = lire("date_effet") <= aujourdhui();
  if (en_vigueur) for (const ancienne of versions) ancienne.en_vigueur = false;
  const document: DocumentRH = {
    code: versions[0]?.code ?? `DOC-${base.documents.length + 1}`,
    titre: lire("titre"),
    type_document: lire("type_document"),
    categorie_personnel: lire("categorie_personnel"),
    version,
    date_effet: lire("date_effet"),
    en_vigueur,
    importe_par: auteur.nom,
    importe_le: maintenant(),
  };
  base.documents.push(document);
  return document;
}

/** Plus petit PDF lisible : une page et une ligne de texte. */
function creerPdf(texte: string): Blob {
  const contenu = `BT /F1 20 Tf 60 760 Td (${texte}) Tj ET`;
  const objets = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
    `<</Length ${contenu.length}>>stream\n${contenu}\nendstream`,
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
  ];
  const corps = objets.map((objet, n) => `${n + 1} 0 obj${objet}endobj`).join("\n");
  return new Blob([`%PDF-1.4\n${corps}\ntrailer<</Root 1 0 R/Size 6>>\n%%EOF`], { type: "application/pdf" });
}

// --- Assistant ---

function trouverConversation(employe: Employe, id: string) {
  const conversation = base.conversations.find((c) => c.id === id && c.employe_id === employe.id);
  if (!conversation) throw new ErreurSimulee("INTROUVABLE", "Cette conversation n'existe pas.");
  return conversation;
}

const numeroMessage = () => base.conversations.flatMap((c) => c.messages).length + 1;

/** Exécute un faux outil et le note dans l'activité et dans le journal, comme les vrais services. */
async function appelerOutil(
  employe: Employe,
  nom: string,
  parametres: Record<string, unknown>,
  donnees: () => Record<string, unknown>,
): Promise<AppelOutil> {
  await attendre(900);
  let resultat: Record<string, unknown>;
  let code_erreur: string | null = null;
  try {
    resultat = { ok: true, donnees: donnees() };
  } catch (e) {
    if (!(e instanceof ErreurSimulee)) throw e;
    code_erreur = e.code;
    resultat = { ok: false, erreur: { code: e.code, message: e.message } };
  }
  const succes = code_erreur === null;
  const rubrique = parametres.rubrique ?? parametres.type;
  const detail = typeof rubrique === "string" ? rubrique : null;
  base.activites.push({ id: base.activites.length + 1, employe_id: employe.id, outil: nom, detail, succes, code_erreur, duree_ms: 12, appele_le: maintenant() });
  base.journal.push({
    id: base.journal.length + 1,
    employe: { id: employe.id, nom: employe.nom, service: nommerService(employe) },
    outil: nom,
    parametres,
    resultat,
    succes,
    cree_le: maintenant(),
  });
  return { nom, parametres, resultat, succes };
}

async function envoyerMessage(employe: Employe, id: string | null, texte: string) {
  const conversation = id ? trouverConversation(employe, id) : null;
  const enAttente = conversation?.messages.find((m) => m.confirmation_etat === "en_attente");
  // « oui » et « non » écrits dans le chat répondent aussi au récapitulatif.
  const oui = /^\s*(oui|je confirme|ok)\b/i.test(texte);
  if (enAttente && (oui || /^\s*non\b/i.test(texte))) {
    conversation!.messages.push(creerMessage(numeroMessage(), "employe", { texte }));
    return confirmer(employe, conversation!.id, enAttente.confirmation!.id, oui);
  }

  const debut = performance.now();
  await attendre(900);
  const contexte = {
    base,
    employe,
    appeler: (nom: string, parametres: Record<string, unknown>, donnees: () => Record<string, unknown>) =>
      appelerOutil(employe, nom, parametres, donnees),
  };
  const reponse = await repondreMessage(contexte, texte);
  await attendre(600);

  // Comme le vrai backend : la conversation est enregistrée seulement quand la réponse est arrivée.
  const cible = conversation ?? { id: crypto.randomUUID(), employe_id: employe.id, titre: texte.slice(0, 60), modifiee_le: "", messages: [] };
  if (!conversation) base.conversations.push(cible);
  if (enAttente) enAttente.confirmation_etat = "remplacee";
  cible.messages.push(creerMessage(numeroMessage(), "employe", { texte }));
  return ajouterReponse(cible, {
    ...reponse,
    confirmation_etat: reponse.confirmation ? "en_attente" : null,
    duree_ms: Math.round(performance.now() - debut),
  });
}

async function confirmer(employe: Employe, id: string, confirmation_id: string, accepte: boolean) {
  const conversation = trouverConversation(employe, id);
  const demande = conversation.messages.find((m) => m.confirmation?.id === confirmation_id && m.confirmation_etat === "en_attente");
  if (!demande) throw new ErreurSimulee("INTROUVABLE", "Cette confirmation n'est plus en attente.");
  const contexte = {
    base,
    employe,
    appeler: (nom: string, parametres: Record<string, unknown>, donnees: () => Record<string, unknown>) =>
      appelerOutil(employe, nom, parametres, donnees),
  };
  const reponse = await repondreConfirmation(contexte, confirmation_id, accepte);
  demande.confirmation_etat = accepte ? "acceptee" : "refusee";
  return ajouterReponse(conversation, reponse);
}

function ajouterReponse(conversation: Base["conversations"][number], contenu: Partial<Message>) {
  const message = creerMessage(numeroMessage(), "assistant", contenu);
  conversation.messages.push(message);
  conversation.modifiee_le = maintenant();
  return { conversation_id: conversation.id, message };
}

// --- Entrée ---

function lireEmploye(options: RequestInit): Employe {
  const jeton = (options.headers as Record<string, string>).Authorization ?? "";
  const employe = base.employes.find((e) => `Bearer simulation-${e.id}` === jeton && e.actif);
  if (!employe) throw new ErreurSimulee("NON_CONNECTE", "Votre session a expiré. Reconnectez-vous.");
  return employe;
}

async function traiter(chemin: string, options: RequestInit): Promise<{ contenu: unknown; statut: number }> {
  const adresse = new URL(chemin, globalThis.location.origin);
  const corps = typeof options.body === "string" ? JSON.parse(options.body) : options.body;

  if (adresse.pathname === "/api/auth/connexion") {
    const employe = base.employes.find((e) => e.email === corps.email.trim().toLowerCase() && e.mot_de_passe === corps.mot_de_passe);
    if (!employe?.actif) throw new ErreurSimulee("NON_CONNECTE", "Adresse ou mot de passe incorrect.");
    return { contenu: { jeton: `simulation-${employe.id}`, utilisateur: utilisateurPublic(employe) }, statut: 200 };
  }
  const verification = /^\/api\/attestations\/([^/]+)$/.exec(adresse.pathname);
  if (verification) {
    const demande = base.demandes.find((d) => d.attestation?.code === decodeURIComponent(verification[1]).toUpperCase());
    if (!demande) throw new ErreurSimulee("INTROUVABLE", "Aucune attestation ne porte ce code.");
    const contenu = { valide: true, type: demande.sous_type, emise_le: demande.attestation!.emise_le, nom: trouverEmploye(demande.employe_id).nom };
    return { contenu, statut: 200 };
  }

  const employe = lireEmploye(options);
  for (const [methode, motif, action, reglages] of ROUTES) {
    const trouve = methode === options.method && motif.exec(adresse.pathname);
    if (!trouve) continue;
    if (reglages?.rh && employe.role !== "rh") throw new ErreurSimulee("NON_AUTORISE", "Cette action est réservée au service RH.");
    const contenu = await action({ employe, ids: trouve.slice(1), filtres: adresse.searchParams, corps });
    return { contenu, statut: reglages?.statut ?? 200 };
  }
  throw new ErreurSimulee("INTROUVABLE", `Route inconnue : ${options.method} ${adresse.pathname}`);
}

/** Répond à la place du backend, avec un petit délai pour voir les chargements. */
export async function repondre(chemin: string, options: RequestInit): Promise<Response> {
  await attendre(200);
  options.signal?.throwIfAborted();
  try {
    const { contenu, statut } = await traiter(chemin, options);
    if (options.method !== "GET") sessionStorage.setItem(CLE_BASE, JSON.stringify(base));
    if (contenu instanceof Blob) return new Response(contenu, { status: statut });
    return Response.json(contenu, { status: statut });
  } catch (e) {
    if (!(e instanceof ErreurSimulee)) throw e;
    return Response.json({ erreur: { code: e.code, message: e.message } }, { status: STATUTS_HTTP[e.code] ?? 422 });
  }
}

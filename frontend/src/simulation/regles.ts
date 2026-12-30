import regles from "../../../corpus/regles.json";
import type { Anomalie, Etude, Saisie } from "../api/types";
import { aujourdhui, listerPeriode, versDate } from "../outils/dates";
import { trierDates } from "../outils/listes";
import { type Base, type Employe, estTravaille, type LigneDemande } from "./donnees";

/** Version courte de regles_rh/, pour les fausses réponses. Les vrais contrôles restent ceux du backend. */

export class ErreurSimulee extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

const REGLES = Object.fromEntries(regles.regles.map((regle) => [regle.id, regle.valeur])) as Record<string, number>;

export const estActive = (demande: LigneDemande) => demande.statut === "en_attente" || demande.statut === "validee";

const estAnnuel = (demande: { type: string; sous_type?: string | null }) =>
  demande.type === "conge" && demande.sous_type === "annuel";

const nombreDeJours = (debut: string, fin: string) => Math.round((+versDate(fin) - +versDate(debut)) / 86_400_000);

export function moisComplets(debut: string, jour = aujourdhui()): number {
  const [a, b] = [versDate(debut), versDate(jour)];
  const mois = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
  return b.getDate() >= a.getDate() ? mois : mois - 1;
}

export function joursEnAttente(base: Base, employe: Employe): number {
  return base.demandes
    .filter((d) => d.employe_id === employe.id && d.statut === "en_attente" && estAnnuel(d))
    .reduce((total, d) => total + d.jours.length, 0);
}

export function placesRestantes(base: Base, session_id: number): number {
  const session = base.sessions.find((s) => s.id === session_id)!;
  return session.places - base.demandes.filter((d) => d.session_id === session_id && estActive(d)).length;
}

export function nommerValidateur(base: Base, employe: Employe, type: string): string {
  if (type === "attestation" || employe.role !== "employe") return "Service RH";
  const service = base.services.find((s) => s.id === employe.service_id)!;
  return `${base.employes.find((e) => e.id === service.manager_id)!.nom} (manager)`;
}

export function peutDecider(base: Base, decideur: Employe, demande: LigneDemande): boolean {
  if (decideur.id === demande.employe_id) return false;
  const employe = base.employes.find((e) => e.id === demande.employe_id)!;
  if (nommerValidateur(base, employe, demande.type) === "Service RH") return decideur.role === "rh";
  return base.services.find((s) => s.id === employe.service_id)!.manager_id === decideur.id;
}

function lundi(jour: string): string {
  const date = versDate(jour);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return date.toDateString();
}

type Controle = {
  base: Base;
  employe: Employe;
  saisie: Saisie;
  /** Demandes en attente ou validées de l'employé, et les jours qu'elles prennent. */
  actives: LigneDemande[];
  occupes: Set<string>;
  anciennete: number;
  disponible: number;
  signaler: (code: string, message: string) => void;
};

function controlerSansSolde({ employe, saisie, anciennete, signaler }: Controle, nombre: number): void {
  if (employe.type_contrat === "CDD") signaler("NON_ELIGIBLE", "Un employé en CDD ne peut pas demander de congé sans solde.");
  if (anciennete < REGLES.conge_sans_solde_anciennete)
    signaler("NON_ELIGIBLE", `Il faut ${REGLES.conge_sans_solde_anciennete} mois d'ancienneté.`);
  if (nombre > REGLES.conge_sans_solde_max) signaler("NON_ELIGIBLE", `Un congé sans solde dure ${REGLES.conge_sans_solde_max} jours au maximum.`);
  if (!saisie.motif?.trim()) signaler("MOTIF_REQUIS", "Un congé sans solde demande un motif.");
}

function lirePeriode(dates: string[]): string[] {
  const [debut, fin] = [dates[0], dates.at(-1)];
  if (!debut || !fin) throw new ErreurSimulee("DATES_INVALIDES", "Un congé demande un type, une date de début et une date de fin.");
  if (fin < debut) throw new ErreurSimulee("DATES_INVALIDES", "La date de fin est avant la date de début.");
  if (nombreDeJours(debut, fin) > 366) throw new ErreurSimulee("DATES_INVALIDES", "La période dépasse un an. Vérifiez les dates.");
  const jours = listerPeriode(debut, fin).filter(estTravaille);
  if (!jours.length) throw new ErreurSimulee("DATES_INVALIDES", "Cette période ne contient aucun jour travaillé.");
  return jours;
}

function etudierConge(controle: Controle): string[] {
  const { saisie, occupes, disponible, signaler } = controle;
  const jours = lirePeriode(saisie.dates);
  const nombre = jours.length;
  if (saisie.dates[0] < aujourdhui()) signaler("DATES_INVALIDES", "La date de début est déjà passée.");
  if (saisie.sous_type !== "exceptionnel") {
    const preavis = nombre >= REGLES.seuil_preavis_long ? REGLES.preavis_conge_long : REGLES.preavis_conge_court;
    const delai = nombreDeJours(aujourdhui(), jours[0]);
    if (delai >= 0 && delai < preavis)
      signaler("PREAVIS_NON_RESPECTE", `Il faut ${preavis} jours de préavis. Le congé commence dans ${delai} jours.`);
  }
  if (jours.some((j) => occupes.has(j))) signaler("CHEVAUCHEMENT", "Une autre demande existe déjà sur au moins un de ces jours.");
  if (saisie.sous_type === "annuel" && disponible < nombre)
    signaler("SOLDE_INSUFFISANT", `La demande compte ${nombre} jours, mais il reste ${disponible} jours disponibles.`);
  if (saisie.sous_type === "exceptionnel" && nombre > REGLES.conge_exceptionnel_max)
    signaler("NON_ELIGIBLE", `Un congé exceptionnel dure ${REGLES.conge_exceptionnel_max} jours au maximum.`);
  if (saisie.sous_type === "sans_solde") controlerSansSolde(controle, nombre);
  return jours;
}

function etudierTeletravail({ saisie, actives, occupes, anciennete, signaler }: Controle): string[] {
  const jours = trierDates(new Set(saisie.dates));
  if (!jours.length) throw new ErreurSimulee("DATES_INVALIDES", "Le télétravail demande au moins un jour.");
  if (jours[0] < aujourdhui()) signaler("DATES_INVALIDES", "La date de début est déjà passée.");
  if (anciennete < REGLES.teletravail_anciennete)
    signaler("NON_ELIGIBLE", `Le télétravail demande ${REGLES.teletravail_anciennete} mois d'ancienneté. Ancienneté : ${anciennete} mois.`);
  if (!jours.every(estTravaille)) signaler("DATES_INVALIDES", "Pas de télétravail le week-end ou un jour férié.");
  if (jours.some((j) => occupes.has(j))) signaler("CHEVAUCHEMENT", "Une autre demande existe déjà sur un de ces jours.");
  const tous = [...new Set([...jours, ...actives.filter((d) => d.type === "teletravail").flatMap((d) => d.jours)])];
  if (jours.some((j) => tous.filter((autre) => lundi(autre) === lundi(j)).length > REGLES.teletravail_max_semaine))
    signaler("NON_ELIGIBLE", `Le télétravail est limité à ${REGLES.teletravail_max_semaine} jours par semaine.`);
  return jours;
}

function etudierFormation({ base, saisie, actives, occupes, anciennete, signaler }: Controle): string[] {
  const session = base.sessions.find((s) => s.id === saisie.session_id);
  if (!session) throw new ErreurSimulee("INTROUVABLE", "Cette session de formation n'existe pas.");
  const jours = listerPeriode(session.date_debut, session.date_fin).filter(estTravaille);
  const annee = session.date_debut.slice(0, 4);
  if (session.date_debut <= aujourdhui()) signaler("DATES_INVALIDES", `La session « ${session.titre} » a déjà commencé.`);
  if (anciennete < REGLES.formation_anciennete)
    signaler("NON_ELIGIBLE", `Une formation demande ${REGLES.formation_anciennete} mois d'ancienneté. Ancienneté : ${anciennete} mois.`);
  if (actives.some((d) => d.session_id === session.id)) signaler("NON_ELIGIBLE", "Cette session est déjà demandée.");
  if (actives.filter((d) => d.type === "formation" && d.debut?.startsWith(annee)).length >= REGLES.formation_max_an)
    signaler("NON_ELIGIBLE", `La limite est de ${REGLES.formation_max_an} formations par an.`);
  if (placesRestantes(base, session.id) < 1) signaler("SESSION_COMPLETE", `La session « ${session.titre} » est complète.`);
  if (jours.some((j) => occupes.has(j))) signaler("CHEVAUCHEMENT", "Une autre demande existe déjà sur ces jours.");
  return jours;
}

/** Une attestation n'a pas de jours, seulement un motif. */
function etudierAttestation({ saisie, signaler }: Controle): string[] {
  if (!saisie.motif?.trim()) signaler("MOTIF_REQUIS", "Une attestation demande un motif.");
  return [];
}

const ETUDES: Record<Saisie["type"], (controle: Controle) => string[]> = {
  conge: etudierConge,
  teletravail: etudierTeletravail,
  formation: etudierFormation,
  attestation: etudierAttestation,
};

/** Contrôle une saisie sans rien créer. */
export function etudier(base: Base, employe: Employe, saisie: Saisie): Etude & { jours: string[] } {
  const actives = base.demandes.filter((d) => d.employe_id === employe.id && estActive(d));
  const anomalies: Anomalie[] = [];
  const disponible = employe.solde - joursEnAttente(base, employe);
  const jours = ETUDES[saisie.type]({
    base,
    employe,
    saisie,
    actives,
    occupes: new Set(actives.flatMap((d) => d.jours)),
    anciennete: moisComplets(employe.date_embauche),
    disponible,
    signaler: (code, message) => anomalies.push({ code, message }),
  });
  return {
    jours,
    nombre_jours: jours.length,
    solde_restant: estAnnuel(saisie) ? disponible - jours.length : disponible,
    validateur: nommerValidateur(base, employe, saisie.type),
    anomalies,
  };
}

/** La même étude au format de l'API, sans la liste des jours. */
export function verifier(base: Base, employe: Employe, saisie: Saisie): Etude {
  const { nombre_jours, solde_restant, validateur, anomalies } = etudier(base, employe, saisie);
  return { nombre_jours, solde_restant, validateur, anomalies };
}

/** Crée une demande conforme. */
export function creer(base: Base, employe: Employe, saisie: Saisie, origine: string): LigneDemande {
  const etude = etudier(base, employe, saisie);
  if (etude.anomalies.length) throw new ErreurSimulee(etude.anomalies[0].code, etude.anomalies[0].message);
  const session = base.sessions.find((s) => s.id === saisie.session_id);
  const motif = saisie.motif?.trim() ?? "";
  const demande: LigneDemande = {
    id: base.demandes.length + 1,
    employe_id: employe.id,
    type: saisie.type,
    sous_type: saisie.sous_type ?? null,
    debut: session?.date_debut ?? saisie.dates[0] ?? null,
    fin: session?.date_fin ?? saisie.dates.at(-1) ?? null,
    jours: etude.jours,
    motif: motif === "" ? null : motif,
    statut: "en_attente",
    origine,
    creee_le: maintenant(),
    session_id: session?.id ?? null,
    decision: null,
    attestation: null,
  };
  base.demandes.push(demande);
  return demande;
}

/** Vérifie qu'une demande peut encore être annulée, et renvoie l'erreur sinon. */
export function refuserAnnulation(demande: LigneDemande): ErreurSimulee | null {
  if (!estActive(demande)) return new ErreurSimulee("DEMANDE_DEJA_TRAITEE", "Cette demande est déjà refusée ou annulée.");
  if (demande.statut === "validee" && demande.type === "attestation")
    return new ErreurSimulee("NON_AUTORISE", "Cette attestation est déjà délivrée. Contactez le service RH.");
  if (demande.statut === "validee" && demande.debut && demande.debut <= aujourdhui())
    return new ErreurSimulee("NON_AUTORISE", "La période a déjà commencé. Contactez le service RH.");
  return null;
}

export function annuler(base: Base, demande: LigneDemande): void {
  const refus = refuserAnnulation(demande);
  if (refus) throw refus;
  if (demande.statut === "validee" && estAnnuel(demande))
    base.employes.find((e) => e.id === demande.employe_id)!.solde += demande.jours.length;
  demande.statut = "annulee";
}

export function decider(base: Base, decideur: Employe, demande: LigneDemande, decision: string, commentaire: string): void {
  if (!peutDecider(base, decideur, demande)) throw new ErreurSimulee("NON_AUTORISE", "Vous n'êtes pas le validateur de cette demande.");
  if (demande.statut !== "en_attente") throw new ErreurSimulee("DEMANDE_DEJA_TRAITEE", "Cette demande n'est plus en attente.");
  if (decision === "refusee" && !commentaire.trim())
    throw new ErreurSimulee("COMMENTAIRE_REQUIS", "Un refus doit être expliqué par un commentaire.");
  const employe = base.employes.find((e) => e.id === demande.employe_id)!;
  if (decision === "validee" && estAnnuel(demande)) {
    if (employe.solde < demande.jours.length)
      throw new ErreurSimulee("SOLDE_INSUFFISANT", `La demande compte ${demande.jours.length} jours, mais le solde est de ${employe.solde} jours.`);
    employe.solde -= demande.jours.length;
  }
  demande.statut = decision === "validee" ? "validee" : "refusee";
  demande.decision = { decision: demande.statut, commentaire: commentaire.trim() || null, validateur: decideur.nom, decidee_le: maintenant() };
  if (decision === "validee" && demande.type === "attestation")
    demande.attestation = { code: `SIMU${String(demande.id).padStart(6, "0")}`, emise_le: maintenant() };
}

export function maintenant(): string {
  const date = new Date();
  return `${aujourdhui()}T${date.toTimeString().slice(0, 8)}`;
}

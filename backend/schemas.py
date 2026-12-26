"""Formats des entrées et des sorties, décrits dans docs/API.md.

Pydantic refuse une entrée incorrecte. Il retire aussi des sorties tout champ qui n'est pas écrit ici :
une donnée confidentielle ne peut pas partir par oubli.
"""

from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field, PlainSerializer, StringConstraints

Role = Literal["employe", "manager", "rh"]
Statut = Literal["en_attente", "validee", "refusee", "annulee"]
TypeDemande = Literal["conge", "teletravail", "formation", "attestation"]
Modalite = Literal["distance", "presentiel"]
TypeContrat = Literal["CDI", "CDD"]

Moment = Annotated[datetime, PlainSerializer(lambda moment: moment.isoformat(timespec="seconds"), return_type=str)]
Texte = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
MotDePasse = Annotated[str, StringConstraints(min_length=8, max_length=128)]
Adresse = Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True, max_length=200)]
AdresseValide = Annotated[Adresse, StringConstraints(pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")]


class DetailErreur(BaseModel):
    code: str
    message: str


class Erreur(BaseModel):
    erreur: DetailErreur


# --- Personnes ---


class EntreeConnexion(BaseModel):
    email: Adresse
    mot_de_passe: str = Field(max_length=128)


class UtilisateurVue(BaseModel):
    employe_id: int
    nom: str
    email: str
    role: Role
    service: str
    poste: str


class UtilisateurGere(UtilisateurVue):
    actif: bool


class SortieConnexion(BaseModel):
    jeton: str
    utilisateur: UtilisateurVue


class SortieMoi(BaseModel):
    utilisateur: UtilisateurVue


class EmployeCourt(BaseModel):
    id: int
    nom: str
    service: str


class ContratVue(BaseModel):
    type_contrat: TypeContrat
    date_embauche: date
    date_fin: date | None
    poste: str
    service: str
    service_id: int
    salaire: int
    anciennete_mois: int
    manager: str | None


class SoldeVue(BaseModel):
    type_conge: str
    solde: float
    en_attente: float
    disponible: float


# --- Demandes ---


class Saisie(BaseModel):
    """Demande remplie dans un formulaire. Les règles RH sont contrôlées ensuite par `regles_rh`."""

    type: TypeDemande
    sous_type: str | None = Field(None, max_length=30)
    dates: list[str] = Field(default_factory=list, max_length=60)
    motif: str | None = Field(None, max_length=500)
    session_id: int | None = None


class AnomalieVue(BaseModel):
    code: str
    message: str


class Verification(BaseModel):
    nombre_jours: int
    solde_restant: float
    validateur: str
    anomalies: list[AnomalieVue]


class SessionCourte(BaseModel):
    id: int
    titre: str


class DecisionVue(BaseModel):
    decision: Literal["validee", "refusee"]
    commentaire: str
    validateur: str
    decidee_le: Moment


class AttestationVue(BaseModel):
    code: str
    emise_le: Moment


class DemandeVue(BaseModel):
    id: int
    numero: str
    type: TypeDemande
    sous_type: str | None
    dates: list[str]
    nombre_jours: int
    motif: str | None
    statut: Statut
    origine: Literal["assistant", "formulaire"]
    creee_le: Moment
    validateur: str
    annulable: bool
    session: SessionCourte | None
    decision: DecisionVue | None
    attestation: AttestationVue | None


class Absent(BaseModel):
    nom: str
    type: TypeDemande
    statut: Statut
    dates: list[str]


class DemandeEquipe(DemandeVue):
    employe: EmployeCourt
    absents: list[Absent]


class SortieDemande(BaseModel):
    demande: DemandeVue


class SortieDemandes(BaseModel):
    demandes: list[DemandeVue]


class SortieDemandesEquipe(BaseModel):
    demandes: list[DemandeEquipe]


class EntreeDecision(BaseModel):
    decision: Literal["validee", "refusee"]
    commentaire: str = Field("", max_length=500)


class VerificationAttestation(BaseModel):
    valide: bool
    type: str
    emise_le: Moment
    nom: str


# --- Dossier, formations et calendrier ---


class Dossier(BaseModel):
    utilisateur: UtilisateurVue
    contrat: ContratVue
    soldes: list[SoldeVue]


class DossierRH(Dossier):
    actif: bool
    demandes: list[DemandeVue]


class TableauDeBord(BaseModel):
    soldes: list[SoldeVue]
    prochaines_absences: list[DemandeVue]
    demandes_en_cours: list[DemandeVue]
    formations: list[DemandeVue]
    a_valider: int


class SessionVue(BaseModel):
    id: int
    titre: str
    competence: str
    description: str
    date_debut: date
    date_fin: date
    duree_jours: int
    modalite: Modalite
    places: int
    places_restantes: int
    deja_demandee: bool


class SortieSession(BaseModel):
    session: SessionVue


class SortieSessions(BaseModel):
    sessions: list[SessionVue]


class EntreeSession(BaseModel):
    titre: Texte
    competence: Texte
    description: str = Field("", max_length=1000)
    date_debut: date
    date_fin: date
    modalite: Modalite
    places: int = Field(ge=1, le=500)


class Ferie(BaseModel):
    date: str
    nom: str


class Calendrier(BaseModel):
    feries: list[Ferie]
    absences: list[DemandeVue]


class AbsenceEquipe(BaseModel):
    type: TypeDemande
    statut: Statut
    jours: list[date]


class LigneEquipe(BaseModel):
    id: int
    nom: str
    absences: list[AbsenceEquipe]


class CalendrierEquipe(BaseModel):
    employes: list[LigneEquipe]
    feries: list[Ferie]


# --- Gestion RH ---


class EmployeListe(BaseModel):
    utilisateur: UtilisateurVue
    actif: bool
    type_contrat: TypeContrat
    solde: float


class SortieEmployes(BaseModel):
    employes: list[EmployeListe]


class EntreeDossier(BaseModel):
    poste: Texte
    service_id: int
    type_contrat: TypeContrat
    date_fin: date | None = None
    salaire: int = Field(gt=0, le=1_000_000)
    solde: float = Field(ge=0, le=365)


class EntreeUtilisateur(EntreeDossier):
    prenom: Texte
    nom: Texte
    email: AdresseValide
    mot_de_passe: MotDePasse
    role: Role
    date_embauche: date


class ModificationUtilisateur(BaseModel):
    role: Role | None = None
    actif: bool | None = None
    mot_de_passe: MotDePasse | None = None


class SortieUtilisateur(BaseModel):
    utilisateur: UtilisateurGere


class SortieUtilisateurs(BaseModel):
    utilisateurs: list[UtilisateurGere]


class ServiceVue(BaseModel):
    id: int
    nom: str
    manager: str | None


class SortieServices(BaseModel):
    services: list[ServiceVue]


# --- Assistant ---


class EntreeMessage(BaseModel):
    conversation_id: str | None = Field(None, max_length=100)
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


class EntreeConfirmation(BaseModel):
    conversation_id: str = Field(max_length=100)
    confirmation_id: str = Field(max_length=100)
    accepte: bool


class MessageVue(BaseModel):
    id: int
    auteur: Literal["employe", "assistant"]
    texte: str
    sources: list[dict]
    outils: list[dict]
    confirmation: dict | None
    confirmation_etat: Literal["en_attente", "acceptee", "refusee", "remplacee"] | None
    duree_ms: int | None
    cree_le: Moment


class SortieMessage(BaseModel):
    conversation_id: str
    message: MessageVue


class ConversationCourte(BaseModel):
    id: str
    titre: str
    modifiee_le: Moment


class SortieConversations(BaseModel):
    conversations: list[ConversationCourte]


class ConversationVue(BaseModel):
    id: str
    titre: str
    messages: list[MessageVue]


class AppelVue(BaseModel):
    id: int
    outil: str
    detail: str | None
    succes: bool
    code_erreur: str | None
    duree_ms: int
    appele_le: Moment


class Activite(BaseModel):
    appels: list[AppelVue]


# --- Contrôle de l'IA et documents ---


class EntreeJournal(BaseModel):
    id: int
    employe: EmployeCourt
    outil: str
    parametres: dict
    resultat: dict
    succes: bool
    cree_le: Moment


class Journal(BaseModel):
    entrees: list[EntreeJournal]
    total: int


class UsageOutil(BaseModel):
    outil: str
    appels: int
    echecs: int


class UsageErreur(BaseModel):
    code: str
    nombre: int


class Statistiques(BaseModel):
    reponses: int
    duree_mediane_ms: int | None
    appels: int
    taux_succes: float | None
    par_outil: list[UsageOutil]
    par_erreur: list[UsageErreur]


class DocumentVue(BaseModel):
    code: str
    titre: str
    type_document: str
    categorie_personnel: str
    version: int
    date_effet: date
    en_vigueur: bool
    importe_par: str | None
    importe_le: Moment | None


class SortieDocuments(BaseModel):
    documents: list[DocumentVue]


class Indexation(BaseModel):
    documents: int
    fragments: int


class SortieImport(Indexation):
    document: DocumentVue


class Sante(BaseModel):
    service_ia: dict
    modele: dict | None
    index: dict | None
    mcp: dict | None

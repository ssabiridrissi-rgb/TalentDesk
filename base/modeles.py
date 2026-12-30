"""Tables de TalentDesk.

Une information est écrite à un seul endroit : les places restantes et le statut d'une inscription, par exemple,
sont calculés à partir des demandes.
"""

from datetime import date, datetime

from sqlalchemy import JSON, CheckConstraint, ForeignKey, UniqueConstraint
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

STATUTS_ACTIFS = ("en_attente", "validee")
# Colonnes visées par les clés étrangères.
CLE_EMPLOYE, CLE_DEMANDE = "employes.id", "demandes.id"


class Modele(DeclarativeBase):
    """Classe de base des tables."""

    type_annotation_map = {dict: JSON, list: JSON}


def parmi(colonne: str, *valeurs: str) -> CheckConstraint:
    """Limite une colonne à quelques valeurs, directement dans la base."""
    liste = ", ".join(f"'{valeur}'" for valeur in valeurs)
    return CheckConstraint(f"{colonne} IN ({liste})", name=f"{colonne}_connu")


# --- Entreprise ---


class Service(Modele):
    __tablename__ = "services"

    id: Mapped[int] = mapped_column(primary_key=True)
    nom: Mapped[str] = mapped_column(unique=True)
    manager_id: Mapped[int | None] = mapped_column(ForeignKey(CLE_EMPLOYE))

    manager: Mapped["Employe | None"] = relationship(foreign_keys=manager_id, post_update=True)


class Employe(Modele):
    __tablename__ = "employes"

    id: Mapped[int] = mapped_column(primary_key=True)
    prenom: Mapped[str]
    nom: Mapped[str]
    poste: Mapped[str]
    service_id: Mapped[int] = mapped_column(ForeignKey("services.id"), index=True)

    service: Mapped[Service] = relationship(foreign_keys=service_id)
    contrat: Mapped["Contrat"] = relationship(back_populates="employe")
    utilisateur: Mapped["Utilisateur"] = relationship(back_populates="employe")
    soldes: Mapped[list["Solde"]] = relationship()
    demandes: Mapped[list["Demande"]] = relationship(back_populates="employe", order_by="Demande.id")

    @property
    def nom_complet(self) -> str:
        return f"{self.prenom} {self.nom}"


class Contrat(Modele):
    """Données confidentielles : visibles par l'employé et le RH, jamais par le manager."""

    __tablename__ = "contrats"
    __table_args__ = (parmi("type_contrat", "CDI", "CDD"), CheckConstraint("salaire > 0", name="salaire_positif"))

    id: Mapped[int] = mapped_column(primary_key=True)
    employe_id: Mapped[int] = mapped_column(ForeignKey(CLE_EMPLOYE), unique=True)
    type_contrat: Mapped[str]
    date_embauche: Mapped[date]
    date_fin: Mapped[date | None]
    salaire: Mapped[int]

    employe: Mapped[Employe] = relationship(back_populates="contrat")


class Utilisateur(Modele):
    """Compte de connexion. Le mot de passe n'est jamais enregistré, seulement son empreinte."""

    __tablename__ = "utilisateurs"
    __table_args__ = (parmi("role", "employe", "manager", "rh"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    employe_id: Mapped[int] = mapped_column(ForeignKey(CLE_EMPLOYE), unique=True)
    email: Mapped[str] = mapped_column(unique=True)
    empreinte: Mapped[str]
    role: Mapped[str]
    actif: Mapped[bool] = mapped_column(default=True)

    employe: Mapped[Employe] = relationship(back_populates="utilisateur")


# --- Congés et demandes ---


class TypeConge(Modele):
    __tablename__ = "types_conges"

    code: Mapped[str] = mapped_column(primary_key=True)
    libelle: Mapped[str]
    paye: Mapped[bool]
    retire_du_solde: Mapped[bool]


class JourFerie(Modele):
    """Jour férié à date fixe, écrit « MM-JJ » : il revient chaque année."""

    __tablename__ = "jours_feries"

    mois_jour: Mapped[str] = mapped_column(primary_key=True)
    nom: Mapped[str]


class Solde(Modele):
    __tablename__ = "soldes"
    __table_args__ = (
        UniqueConstraint("employe_id", "type_conge"),
        CheckConstraint("jours >= 0", name="solde_jamais_negatif"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    employe_id: Mapped[int] = mapped_column(ForeignKey(CLE_EMPLOYE))
    type_conge: Mapped[str] = mapped_column(ForeignKey("types_conges.code"))
    jours: Mapped[float]


class Demande(Modele):
    __tablename__ = "demandes"
    __table_args__ = (
        parmi("type", "conge", "teletravail", "formation", "attestation"),
        parmi("statut", "en_attente", "validee", "refusee", "annulee"),
        parmi("origine", "assistant", "formulaire"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    employe_id: Mapped[int] = mapped_column(ForeignKey(CLE_EMPLOYE), index=True)
    type: Mapped[str]
    sous_type: Mapped[str | None]
    date_debut: Mapped[date | None]
    date_fin: Mapped[date | None]
    nombre_jours: Mapped[int]
    motif: Mapped[str | None]
    statut: Mapped[str] = mapped_column(default="en_attente", index=True)
    origine: Mapped[str]
    # Un même « oui » ne crée jamais deux demandes.
    confirmation_id: Mapped[str | None] = mapped_column(unique=True)
    creee_le: Mapped[datetime]

    employe: Mapped[Employe] = relationship(back_populates="demandes")
    jours: Mapped[list["JourDemande"]] = relationship(order_by="JourDemande.jour")
    validation: Mapped["Validation | None"] = relationship(back_populates="demande")
    inscription: Mapped["Inscription | None"] = relationship(back_populates="demande")
    attestation: Mapped["Attestation | None"] = relationship(back_populates="demande")

    @property
    def numero(self) -> str:
        return f"DEM-{self.id:04d}"

    @property
    def dates(self) -> list[str]:
        """Dates au format du contrat : début et fin, ou chaque jour pour le télétravail."""
        if self.type == "teletravail":
            return [jour.jour.isoformat() for jour in self.jours]
        return [self.date_debut.isoformat(), self.date_fin.isoformat()] if self.date_debut and self.date_fin else []


class JourDemande(Modele):
    """Un jour travaillé couvert par une demande. Sert aux chevauchements et au calendrier d'équipe."""

    __tablename__ = "jours_demandes"

    demande_id: Mapped[int] = mapped_column(ForeignKey(CLE_DEMANDE), primary_key=True)
    jour: Mapped[date] = mapped_column(primary_key=True, index=True)


class Validation(Modele):
    """Décision d'un manager ou du RH, avec son commentaire."""

    __tablename__ = "validations"
    __table_args__ = (
        parmi("decision", "validee", "refusee"),
        CheckConstraint("decision = 'validee' OR length(trim(commentaire)) > 0", name="refus_explique"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    demande_id: Mapped[int] = mapped_column(ForeignKey(CLE_DEMANDE), unique=True)
    validateur_id: Mapped[int] = mapped_column(ForeignKey(CLE_EMPLOYE))
    decision: Mapped[str]
    commentaire: Mapped[str] = mapped_column(default="")
    decidee_le: Mapped[datetime]

    demande: Mapped[Demande] = relationship(back_populates="validation")
    validateur: Mapped[Employe] = relationship()


class Attestation(Modele):
    """Document produit quand le RH valide une demande d'attestation."""

    __tablename__ = "attestations"

    demande_id: Mapped[int] = mapped_column(ForeignKey(CLE_DEMANDE), primary_key=True)
    code: Mapped[str] = mapped_column(unique=True)
    emise_le: Mapped[datetime]

    demande: Mapped[Demande] = relationship(back_populates="attestation")


# --- Formations ---


class SessionFormation(Modele):
    __tablename__ = "sessions"
    __table_args__ = (
        parmi("modalite", "distance", "presentiel"),
        CheckConstraint("places >= 0", name="places_positives"),
        CheckConstraint("date_fin >= date_debut", name="dates_dans_l_ordre"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    titre: Mapped[str]
    competence: Mapped[str]
    description: Mapped[str] = mapped_column(default="")
    date_debut: Mapped[date]
    date_fin: Mapped[date]
    duree_jours: Mapped[int]
    modalite: Mapped[str]
    places: Mapped[int]

    inscriptions: Mapped[list["Inscription"]] = relationship(back_populates="session")

    @property
    def places_restantes(self) -> int:
        """Une demande en attente ou validée réserve une place."""
        prises = sum(inscription.demande.statut in STATUTS_ACTIFS for inscription in self.inscriptions)
        return max(self.places - prises, 0)


class Inscription(Modele):
    """Lien entre une demande de formation et sa session. Le statut est celui de la demande."""

    __tablename__ = "inscriptions"

    demande_id: Mapped[int] = mapped_column(ForeignKey(CLE_DEMANDE), primary_key=True)
    session_id: Mapped[int] = mapped_column(ForeignKey("sessions.id"), index=True)

    demande: Mapped[Demande] = relationship(back_populates="inscription")
    session: Mapped[SessionFormation] = relationship(back_populates="inscriptions")


# --- Assistant ---


class Conversation(Modele):
    __tablename__ = "conversations"

    id: Mapped[str] = mapped_column(primary_key=True)
    employe_id: Mapped[int] = mapped_column(ForeignKey(CLE_EMPLOYE), index=True)
    titre: Mapped[str]
    creee_le: Mapped[datetime]
    modifiee_le: Mapped[datetime]

    messages: Mapped[list["Message"]] = relationship(order_by="Message.id")


class Message(Modele):
    __tablename__ = "messages"
    __table_args__ = (
        parmi("auteur", "employe", "assistant"),
        parmi("confirmation_etat", "en_attente", "acceptee", "refusee", "remplacee"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    conversation_id: Mapped[str] = mapped_column(ForeignKey("conversations.id"), index=True)
    auteur: Mapped[str]
    texte: Mapped[str]
    sources: Mapped[list] = mapped_column(default=list)
    outils: Mapped[list] = mapped_column(default=list)
    confirmation: Mapped[dict | None]
    confirmation_etat: Mapped[str | None]
    duree_ms: Mapped[int | None]
    cree_le: Mapped[datetime]


class Document(Modele):
    """Métadonnées d'un document RH. Le texte et l'index restent dans le service IA."""

    __tablename__ = "documents"
    __table_args__ = (UniqueConstraint("code", "version"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str]
    titre: Mapped[str]
    type_document: Mapped[str]
    categorie_personnel: Mapped[str]
    version: Mapped[int]
    date_effet: Mapped[date]
    en_vigueur: Mapped[bool]
    importe_par: Mapped[int | None] = mapped_column(ForeignKey(CLE_EMPLOYE))
    importe_le: Mapped[datetime | None]


class JournalAgent(Modele):
    """Historique des outils utilisés par l'agent, écrit par le backend à partir de chaque réponse."""

    __tablename__ = "journal_agent"

    id: Mapped[int] = mapped_column(primary_key=True)
    employe_id: Mapped[int] = mapped_column(ForeignKey(CLE_EMPLOYE), index=True)
    conversation_id: Mapped[str] = mapped_column(ForeignKey("conversations.id"))
    outil: Mapped[str]
    parametres: Mapped[dict]
    resultat: Mapped[dict]
    succes: Mapped[bool]
    cree_le: Mapped[datetime] = mapped_column(index=True)

    employe: Mapped[Employe] = relationship()


class AppelMCP(Modele):
    """Appel reçu par le serveur MCP, écrit aussitôt pour le suivi en direct.

    Aucun paramètre ni résultat n'est gardé ici : ils peuvent contenir un salaire.
    """

    __tablename__ = "appels_mcp"

    id: Mapped[int] = mapped_column(primary_key=True)
    employe_id: Mapped[int] = mapped_column(ForeignKey(CLE_EMPLOYE), index=True)
    outil: Mapped[str]
    # Précision sans donnée personnelle, par exemple la rubrique lue.
    detail: Mapped[str | None]
    succes: Mapped[bool]
    code_erreur: Mapped[str | None]
    duree_ms: Mapped[int]
    appele_le: Mapped[datetime] = mapped_column(index=True)

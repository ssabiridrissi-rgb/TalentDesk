"""Formats des demandes et des réponses, vérifiés par Pydantic."""

from datetime import date
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from agent.calendrier import ecrire_date

NOMS_CONGES = {
    "annuel": "congé annuel",
    "exceptionnel": "congé exceptionnel",
    "sans_solde": "congé sans solde",
}


class DemandeRH(BaseModel):
    """Demande structurée, préparée par le modèle à partir d'une phrase libre."""

    type: Literal["conge", "teletravail", "formation", "attestation"]
    dates: list[date] = Field(default_factory=list)
    sous_type: Literal["annuel", "exceptionnel", "sans_solde", "travail", "salaire"] | None = None
    motif: str | None = None
    session_id: int | None = None

    @model_validator(mode="after")
    def completer_type_de_conge(self) -> "DemandeRH":
        """Un congé sans précision est un congé annuel. L'employé le voit avant de confirmer."""
        if self.type == "conge" and self.sous_type is None:
            self.sous_type = "annuel"
        return self

    def parametres(self) -> dict:
        """Prépare les paramètres de l'outil MCP."""
        parametres = self.model_dump(mode="json", exclude_none=True)
        # Un congé d'un seul jour commence et finit le même jour.
        if self.type == "conge" and len(self.dates) == 1:
            parametres["dates"] *= 2
        return parametres

    def ecrire(self) -> str:
        """Écrit la demande en français."""
        dates = [ecrire_date(jour) for jour in self.dates]
        if self.type == "conge":
            nom = NOMS_CONGES.get(self.sous_type or "", "congé")
            if len(set(dates)) == 1:
                return f"{nom} le {dates[0]}"
            return f"{nom} du {dates[0]} au {dates[-1]}" if dates else nom
        if self.type == "teletravail":
            return "télétravail le " + " et le ".join(dates)
        if self.type == "formation":
            return f"inscription à la session de formation n° {self.session_id}"
        return f"attestation de {self.sous_type or 'type inconnu'}"


class Confirmation(BaseModel):
    """Récapitulatif montré à l'employé avant la création."""

    id: str
    type: str
    dates: list[str]
    nombre_jours: float
    solde_restant: float
    motif: str | None
    validateur: str


class Source(BaseModel):
    """Passage d'un document utilisé dans la réponse."""

    document: str
    section: str
    version: int
    date_effet: str
    extrait: str


class AppelOutil(BaseModel):
    """Outil appelé pendant la réponse, avec son résultat."""

    nom: str
    parametres: dict
    resultat: dict
    succes: bool


class ReponseIA(BaseModel):
    """Réponse des routes /ia/messages et /ia/confirmations."""

    reponse: str
    sources: list[Source]
    outils: list[AppelOutil]
    confirmation: Confirmation | None

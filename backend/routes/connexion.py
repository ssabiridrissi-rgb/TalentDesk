"""Connexion et personne connectée."""

from fastapi import APIRouter
from sqlalchemy import select

from backend import schemas
from backend.dependances import BaseRH, Connecte, creer_jeton
from backend.vues import decrire_utilisateur
from base.modeles import Utilisateur
from base.mots_de_passe import creer_empreinte, verifier_mot_de_passe
from regles_rh.demandes import trouver_employe
from regles_rh.erreurs import ErreurRH

routes = APIRouter(tags=["Connexion"])

# Comparée quand l'adresse est inconnue : la réponse prend le même temps et ne révèle pas quels comptes existent.
EMPREINTE_VIDE = creer_empreinte("aucun compte")


@routes.post("/auth/connexion")
def connecter(entree: schemas.EntreeConnexion, base: BaseRH) -> schemas.SortieConnexion:
    """Vérifie l'adresse et le mot de passe, puis renvoie un jeton valable 8 heures."""
    with base.lire() as session:
        compte = session.scalar(select(Utilisateur).where(Utilisateur.email == entree.email))
        correct = verifier_mot_de_passe(entree.mot_de_passe, compte.empreinte if compte else EMPREINTE_VIDE)
        if compte is None or not correct or not compte.actif:
            raise ErreurRH("NON_CONNECTE", "Adresse ou mot de passe incorrect, ou compte désactivé.")
        return schemas.SortieConnexion(jeton=creer_jeton(compte), utilisateur=decrire_utilisateur(compte.employe))


@routes.get("/moi")
def lire_moi(identite: Connecte, base: BaseRH) -> schemas.SortieMoi:
    """Renvoie la personne connectée."""
    with base.lire() as session:
        return schemas.SortieMoi(utilisateur=decrire_utilisateur(trouver_employe(session, identite.employe_id)))

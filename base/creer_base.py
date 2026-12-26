"""Crée la base et la remplit avec les données de démonstration.

Commandes, depuis la racine du projet :
    uv run python -m base.creer_base                    (ne touche pas à une base existante)
    uv run python -m base.creer_base --reinitialiser    (efface tout et recommence)
"""

import argparse
import sys
from datetime import date

from sqlalchemy import func, inspect, select

from base.connexion import Base, lire_chemin
from base.donnees_demo import MOT_DE_PASSE_DEMO, remplir
from base.modeles import Demande, Employe, Modele, Service, SessionFormation


def creer_base(base: Base, aujourdhui: date | None = None) -> None:
    """Crée les tables et les données. Tout est annulé si une étape échoue."""
    with base.ecrire() as session:
        Modele.metadata.create_all(session.connection())
        remplir(session, aujourdhui or date.today())


def vider(base: Base) -> None:
    """Efface toutes les tables."""
    with base.moteur.connect() as connexion:
        connexion.exec_driver_sql("COMMIT")
        connexion.exec_driver_sql("PRAGMA foreign_keys = OFF")
        for table in inspect(connexion).get_table_names():
            connexion.exec_driver_sql(f'DROP TABLE "{table}"')
    base.moteur.dispose()


def main() -> None:
    parseur = argparse.ArgumentParser(description="Crée la base de TalentDesk.")
    parseur.add_argument("--reinitialiser", action="store_true", help="efface la base avant de la recréer")
    options = parseur.parse_args()

    base = Base(lire_chemin())
    if inspect(base.moteur).get_table_names():
        if not options.reinitialiser:
            sys.exit(f"La base existe déjà : {base.chemin}\nAjoutez --reinitialiser pour tout effacer et recommencer.")
        vider(base)
    creer_base(base)

    with base.lire() as session:
        print(f"Base créée : {base.chemin}")
        for nom, table in (
            ("services", Service),
            ("employés", Employe),
            ("sessions de formation", SessionFormation),
            ("demandes", Demande),
        ):
            print(f"  {session.scalar(select(func.count()).select_from(table))} {nom}")
    print(f"Comptes : karim, nadia, mehdi, omar, manager, rh (@talentdesk.test). Mot de passe : {MOT_DE_PASSE_DEMO}")


if __name__ == "__main__":
    main()

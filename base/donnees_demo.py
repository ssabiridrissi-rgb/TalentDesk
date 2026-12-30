"""Données de démonstration, toutes fictives.

Les dates sont calculées à partir du jour d'installation : « le mois prochain » donne toujours un résultat.
Les identifiants 1 à 6 sont ceux des tests de Saad (tests_integration/cas.py) : ne pas les changer.
"""

from datetime import date, datetime, time, timedelta

from sqlalchemy.orm import Session

from base.modeles import (
    Attestation,
    Contrat,
    Demande,
    Employe,
    Inscription,
    JourDemande,
    JourFerie,
    Service,
    SessionFormation,
    Solde,
    TypeConge,
    Utilisateur,
    Validation,
)
from base.mots_de_passe import creer_empreinte
from regles_rh.calendrier import est_travaille, lister_jours
from regles_rh.valeurs import JOURS_FERIES

# Mot de passe public, commun aux comptes fictifs. Il est écrit dans le README.
MOT_DE_PASSE_DEMO = "TalentDesk2026"

FERIES = {jour["date"] for jour in JOURS_FERIES}

# code, libellé, payé, retiré du solde
TYPES_CONGES = [
    ("annuel", "Congé annuel", True, True),
    ("exceptionnel", "Congé exceptionnel", True, False),
    ("sans_solde", "Congé sans solde", False, False),
]

SERVICES = {1: "Projets", 2: "Administration", 3: "Commercial"}
MANAGERS = {1: 4, 2: 7, 3: 11}

# id, prénom, nom, adresse, rôle, service, poste, contrat, ancienneté en jours, salaire, solde
EMPLOYES = [
    (1, "Karim", "Alaoui", "karim", "employe", 1, "Chef de projet junior", "CDI", 365 * 5 + 2, 14000, 12),
    (2, "Nadia", "Berrada", "nadia", "employe", 1, "Chargée d'études", "CDI", 365 * 3 + 2, 12000, 10),
    (3, "Mehdi", "Chraibi", "mehdi", "employe", 1, "Développeur", "CDI", 62, 11000, 3),
    (4, "Salma", "Bennani", "manager", "manager", 1, "Responsable projets", "CDI", 365 * 7 + 2, 22000, 15),
    (5, "Hind", "Tazi", "rh", "rh", 2, "Gestionnaire RH", "CDI", 365 * 6 + 2, 16000, 15),
    (6, "Omar", "Idrissi", "omar", "employe", 1, "Testeur logiciel", "CDD", 365 * 2 + 2, 10000, 8),
    (7, "Rachid", "Lahlou", "rachid", "manager", 2, "Responsable administratif", "CDI", 365 * 9 + 3, 21000, 17),
    (8, "Imane", "Ziani", "imane", "rh", 2, "Gestionnaire RH", "CDI", 365 * 2 + 40, 15000, 11),
    (9, "Younes", "Kabbaj", "younes", "employe", 2, "Comptable", "CDI", 365 * 4 + 90, 13000, 14),
    (10, "Sara", "Filali", "sara", "employe", 2, "Assistante de direction", "CDD", 240, 9000, 7),
    (11, "Leila", "Mansouri", "leila", "manager", 3, "Responsable commerciale", "CDI", 365 * 8 + 2, 23000, 13),
    (12, "Amine", "Benjelloun", "amine", "employe", 3, "Commercial", "CDI", 365 * 1 + 60, 11500, 9),
    (13, "Kenza", "Amrani", "kenza", "employe", 3, "Chargée de clientèle", "CDI", 365 * 3 + 150, 12500, 16),
    (14, "Hamza", "Naciri", "hamza", "employe", 3, "Commercial", "CDI", 365 * 2 + 200, 11800, 6),
    (15, "Zineb", "Ouazzani", "zineb", "employe", 3, "Chargée de marketing", "CDI", 365 * 6 + 80, 14500, 18),
]


def jour_travaille(jour: date) -> date:
    """Avance jusqu'au prochain jour travaillé."""
    while not est_travaille(jour, FERIES):
        jour += timedelta(days=1)
    return jour


def dans_un_mois(aujourdhui: date, decalage: int, jour: int) -> date:
    """Renvoie un jour d'un mois à venir : 1 pour le mois prochain."""
    mois = aujourdhui.month - 1 + decalage
    return date(aujourdhui.year + mois // 12, mois % 12 + 1, jour)


def placer_session(debut: date, duree: int) -> tuple[date, date]:
    """Place une session un lundi ou après, sur des jours travaillés qui se suivent."""
    debut += timedelta(days=(7 - debut.weekday()) % 7)
    while True:
        fin = debut + timedelta(days=duree - 1)
        if len(lister_jours(debut, fin, FERIES)) == duree:
            return debut, fin
        debut += timedelta(days=1)


def creer_sessions(aujourdhui: date) -> list[SessionFormation]:
    """Crée les 12 sessions du catalogue. Les titres 1 à 6 sont ceux des tests de Saad."""

    def session(titre, competence, debut, duree, modalite, places, description) -> SessionFormation:
        premier, dernier = placer_session(debut, duree)
        return SessionFormation(
            titre=titre,
            competence=competence,
            date_debut=premier,
            date_fin=dernier,
            duree_jours=duree,
            modalite=modalite,
            places=places,
            description=description,
        )

    def mois(decalage: int, jour: int) -> date:
        return dans_un_mois(aujourdhui, decalage, jour)

    # Pour rester dans le trimestre en cours, cette session commence dès le prochain jour travaillé.
    agile = jour_travaille(aujourdhui + timedelta(days=1))
    sessions = [
        session("Python pour débuter", "Programmation", mois(2, 5), 2, "distance", 6,
                "Les bases du langage, avec des exercices courts."),
        session("Python avancé", "Programmation", mois(2, 12), 4, "distance", 5,
                "Objets, tests et organisation d'un projet."),
        session("Analyse de données avec Power BI", "Analyse", mois(1, 4), 3, "distance", 4,
                "Importer des données, créer des mesures et un tableau de bord."),
        session("Analyse de données avec Excel", "Analyse", mois(1, 15), 2, "distance", 8,
                "Tableaux croisés, graphiques et nettoyage des données."),
        SessionFormation(
            titre="Gestion de projet agile", competence="Organisation", date_debut=agile,
            date_fin=jour_travaille(agile + timedelta(days=1)), duree_jours=2, modalite="presentiel", places=4,
            description="Découper le travail, prioriser et animer une équipe.",
        ),
        session("Communication en équipe", "Communication", mois(1, 10), 1, "presentiel", 2,
                "Écouter, reformuler et donner un retour utile."),
        session("Prise de parole en public", "Communication", mois(2, 18), 2, "presentiel", 10,
                "Préparer un message clair et gérer son stress."),
        session("Anglais professionnel", "Langues", mois(3, 1), 5, "distance", 12,
                "Réunions, courriels et présentations en anglais."),
        session("Cybersécurité au quotidien", "Informatique", mois(1, 20), 1, "distance", 20,
                "Reconnaître un message piégé et protéger ses comptes."),
        session("Négociation commerciale", "Vente", mois(2, 20), 3, "presentiel", 8,
                "Préparer un entretien et défendre son prix."),
        session("Gestion du temps et des priorités", "Organisation", mois(3, 10), 1, "distance", 15,
                "Planifier sa semaine et limiter les interruptions."),
        session("Droit du travail pour managers", "Management", mois(4, 5), 2, "presentiel", 6,
                "Les bases utiles pour encadrer une équipe."),
    ]  # fmt: skip
    for numero, formation in enumerate(sessions, start=1):
        formation.id = numero
    return sessions


def creer_employes(session: Session, aujourdhui: date) -> None:
    """Crée les services, les employés, leurs contrats, leurs soldes et leurs comptes."""
    session.add_all(Service(id=numero, nom=nom) for numero, nom in SERVICES.items())
    session.flush()
    for numero, prenom, nom, adresse, role, service, poste, contrat, jours, salaire, solde in EMPLOYES:
        embauche = aujourdhui - timedelta(days=jours)
        employe = Employe(id=numero, prenom=prenom, nom=nom, poste=poste, service_id=service)
        employe.contrat = Contrat(
            type_contrat=contrat,
            date_embauche=embauche,
            date_fin=aujourdhui + timedelta(days=180) if contrat == "CDD" else None,
            salaire=salaire,
        )
        employe.soldes = [Solde(type_conge="annuel", jours=solde)]
        employe.utilisateur = Utilisateur(
            email=f"{adresse}@talentdesk.test", empreinte=creer_empreinte(MOT_DE_PASSE_DEMO), role=role
        )
        session.add(employe)
    session.flush()
    for service, manager in MANAGERS.items():
        session.get_one(Service, service).manager_id = manager


# Employé, type, sous-type, début (jours après l'installation), jours travaillés, statut, motif, commentaire.
# Karim, Nadia et Mehdi n'ont rien sur les dates utilisées par les scénarios du sujet.
DEMANDES = [
    (1, "conge", "annuel", -150, 5, "validee", "Vacances d'été", "Bonnes vacances !"),
    (1, "teletravail", None, 9, 1, "validee", None, ""),
    (1, "attestation", "travail", None, 0, "validee", "Dossier de location", ""),
    (2, "conge", "annuel", -90, 3, "validee", None, ""),
    (2, "conge", "annuel", -40, 2, "refusee", None, "Livraison du projet cette semaine-là."),
    (3, "attestation", "travail", None, 0, "en_attente", "Ouverture d'un compte bancaire", ""),
    (6, "conge", "annuel", 24, 3, "en_attente", "Voyage en famille", ""),
    (6, "teletravail", None, 11, 2, "en_attente", None, ""),
    (4, "conge", "annuel", 30, 5, "en_attente", None, ""),
    (8, "conge", "annuel", 40, 2, "en_attente", None, ""),
    (9, "conge", "annuel", 25, 4, "en_attente", None, ""),
    (9, "conge", "exceptionnel", -60, 3, "validee", "Déménagement", "Justificatif reçu."),
    (10, "teletravail", None, 13, 1, "refusee", None, "Réunion d'équipe sur place ce jour-là."),
    (12, "conge", "sans_solde", 50, 10, "en_attente", "Projet personnel", ""),
    (12, "conge", "annuel", 20, 2, "annulee", None, ""),
    (13, "conge", "annuel", 22, 5, "validee", None, "D'accord, Zineb assure le suivi."),
    (15, "conge", "annuel", 24, 3, "en_attente", None, ""),
]
# Employé, session, statut. « Communication en équipe » (2 places) est ainsi complète.
INSCRIPTIONS = [(10, 6, "validee"), (14, 6, "en_attente"), (11, 9, "validee")]


def creer_demandes(session: Session, aujourdhui: date) -> None:
    """Crée 20 demandes de statuts variés, avec leurs décisions."""
    for employe, type_demande, sous_type, decalage, nombre, statut, motif, commentaire in DEMANDES:
        jours = []
        if decalage is not None:
            jour = aujourdhui + timedelta(days=decalage)
            while len(jours) < nombre:
                jour = jour_travaille(jour)
                jours.append(jour)
                jour += timedelta(days=1)
        demande = Demande(type=type_demande, sous_type=sous_type, motif=motif)
        enregistrer(session, demande, employe, jours, statut, commentaire, aujourdhui)
    for employe, numero, statut in INSCRIPTIONS:
        formation = session.get_one(SessionFormation, numero)
        demande = Demande(type="formation", inscription=Inscription(session=formation))
        jours = lister_jours(formation.date_debut, formation.date_fin, FERIES)
        enregistrer(session, demande, employe, jours, statut, "", aujourdhui)


def enregistrer(
    session: Session,
    demande: Demande,
    employe_id: int,
    jours: list[date],
    statut: str,
    commentaire: str,
    aujourdhui: date,
) -> None:
    """Complète une demande et ajoute la décision de la bonne personne."""
    # Une demande passée a été faite 20 jours avant l'absence ; une demande à venir, il y a quelques jours.
    avant = min(aujourdhui, jours[0]) if jours else aujourdhui
    ecart = 20 if avant < aujourdhui else 4
    creee_le = datetime.combine(avant - timedelta(days=ecart), time(9, 30))
    demande.employe_id = employe_id
    demande.statut = statut
    demande.origine = "formulaire"
    demande.creee_le = creee_le
    demande.nombre_jours = len(jours)
    if jours:
        demande.date_debut, demande.date_fin = jours[0], jours[-1]
        demande.jours = [JourDemande(jour=jour) for jour in jours]
    session.add(demande)
    session.flush()

    if statut in ("validee", "refusee"):
        employe = session.get_one(Employe, employe_id)
        par_le_rh = demande.type == "attestation" or employe.utilisateur.role != "employe"
        validateur = 5 if par_le_rh else MANAGERS[employe.service_id]
        decidee_le = creee_le + timedelta(days=1, hours=2)
        demande.validation = Validation(
            validateur_id=validateur, decision=statut, commentaire=commentaire, decidee_le=decidee_le
        )
        if demande.type == "attestation" and statut == "validee":
            demande.attestation = Attestation(code=f"DEMO{demande.id:06d}", emise_le=decidee_le)


def remplir(session: Session, aujourdhui: date) -> None:
    """Remplit une base vide."""
    session.add_all(
        TypeConge(code=code, libelle=libelle, paye=paye, retire_du_solde=retire)
        for code, libelle, paye, retire in TYPES_CONGES
    )
    session.add_all(JourFerie(mois_jour=jour["date"], nom=jour["nom"]) for jour in JOURS_FERIES)
    session.flush()
    creer_employes(session, aujourdhui)
    session.add_all(creer_sessions(aujourdhui))
    session.flush()
    creer_demandes(session, aujourdhui)

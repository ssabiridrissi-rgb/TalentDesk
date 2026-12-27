import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";

import { api, avecFiltres } from "../../api/client";
import { useAction, useLecture } from "../../api/requetes";
import { useUtilisateur } from "../../api/session";
import type { DossierRH, LigneEmploye, Role, SaisieCompte, SaisieDossier, Service, TypeContrat } from "../../api/types";
import { useAnnonce } from "../../composants/Annonces";
import { Rangee } from "../../composants/Carreau";
import { ChampListe, ChampTexte } from "../../composants/Champ";
import { LigneDemande } from "../../composants/Demandes";
import { EtatVide, Resultat } from "../../composants/Etats";
import { Page } from "../../composants/Page";
import { Tableau } from "../../composants/Tableau";
import { aujourdhui } from "../../outils/dates";
import { compter, ROLES } from "../../outils/libelles";
import { FicheContrat } from "./Dossier";

const CONTRATS: Record<TypeContrat, string> = { CDI: "CDI", CDD: "CDD" };
const MOT_DE_PASSE_MIN = 8;

/** Toutes les personnes de l'entreprise : dossier et compte au même endroit. L'adresse garde la personne ouverte. */
export function Employes() {
  const { id } = useParams();
  const naviguer = useNavigate();
  const [recherche, setRecherche] = useState("");
  const [service, setService] = useState("");
  const services = Object.fromEntries((useLecture<{ services: Service[] }>("/api/services").donnees?.services ?? []).map((s) => [s.id, s.nom]));
  const lecture = useLecture<{ employes: LigneEmploye[] }>(avecFiltres("/api/employes", { recherche: recherche.trim(), service_id: service }));
  const panneau = useRef<HTMLDivElement>(null);
  const nombre = lecture.donnees?.employes.length;

  // Sur un petit écran, le panneau est sous la liste.
  useEffect(() => {
    if (id && matchMedia("(max-width: 64rem)").matches) panneau.current?.lastElementChild?.scrollIntoView();
  }, [id]);

  return (
    <Page
      onglet="Employés"
      titre={nombre ? compter(nombre, "personne.", "personnes.") : "Employés"}
      outils={
        <div className="filtres" role="search" aria-label="Chercher un employé">
          <ChampTexte libelle="Nom ou poste" type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
          <ChampListe libelle="Service" vide="Tous les services" options={services} value={service} onChange={(e) => setService(e.target.value)} />
        </div>
      }
    >
      <div className="deux-colonnes colonnes-panneau">
        <Resultat lecture={lecture}>
          {({ employes }) =>
            employes.length ? (
              <Tableau
                legende="Employés"
                lignes={employes}
                cle={(e) => e.utilisateur.employe_id}
                choisie={Number(id)}
                colonnes={[
                  {
                    titre: "Employé",
                    valeur: ({ utilisateur, actif }) => (
                      <button type="button" className="nom-employe" onClick={() => naviguer(`/gestion/employes/${utilisateur.employe_id}`)}>
                        <strong>{utilisateur.nom}</strong>
                        <span className="aide">
                          {utilisateur.poste}
                          {!actif && ", compte désactivé"}
                        </span>
                      </button>
                    ),
                  },
                  { titre: "Service", valeur: (e) => e.utilisateur.service },
                  { titre: "Contrat", valeur: (e) => e.type_contrat },
                  {
                    titre: "Jours de congé restants",
                    valeur: (e) => (
                      <span className="jours-restants">
                        <strong>{e.solde.toLocaleString("fr-FR")}</strong>
                        <Rangee plein={Math.min(e.solde, 30)} matiere="conge" cote="0.75rem" />
                      </span>
                    ),
                  },
                ]}
              />
            ) : (
              <EtatVide titre="Aucun employé trouvé">
                <button
                  type="button"
                  className="bouton bouton-secondaire"
                  onClick={() => {
                    setRecherche("");
                    setService("");
                  }}
                >
                  Effacer les filtres
                </button>
              </EtatVide>
            )
          }
        </Resultat>
        <div className="colonne-collee" ref={panneau}>
          {id !== "nouveau" && (
            <button type="button" className="bouton bouton-secondaire" onClick={() => naviguer("/gestion/employes/nouveau")}>
              Ajouter un employé
            </button>
          )}
          {id === "nouveau" ? (
            <Creation services={services} surFin={lecture.relire} />
          ) : id ? (
            <Fiche key={id} id={Number(id)} services={services} surEnregistrement={lecture.relire} />
          ) : (
            <p className="panneau">Choisissez une personne pour voir son dossier et son compte.</p>
          )}
        </div>
      </div>
    </Page>
  );
}

function Fiche({ id, services, surEnregistrement }: { id: number; services: Record<string, string>; surEnregistrement: () => void }) {
  const moi = useUtilisateur();
  const lecture = useLecture<DossierRH>(`/api/employes/${id}`);
  return (
    <div className="panneau">
      <Resultat lecture={lecture}>
        {(dossier) => (
          <>
            <h2>{dossier.utilisateur.nom}</h2>
            {id === moi.employe_id ? (
              <>
                <p>Votre dossier est modifiable seulement par un autre gestionnaire RH.</p>
                <FicheContrat email={dossier.utilisateur.email} contrat={dossier.contrat} />
              </>
            ) : (
              <Modification
                dossier={dossier}
                services={services}
                surEnregistrement={() => {
                  lecture.relire();
                  surEnregistrement();
                }}
              />
            )}
            <details className="details">
              <summary>{dossier.demandes.length ? compter(dossier.demandes.length, "demande") : "Aucune demande"}</summary>
              {dossier.demandes.map((demande) => (
                <LigneDemande key={demande.id} demande={demande} />
              ))}
            </details>
          </>
        )}
      </Resultat>
    </div>
  );
}

function Modification({ dossier, services, surEnregistrement }: { dossier: DossierRH; services: Record<string, string>; surEnregistrement: () => void }) {
  const { contrat, soldes, utilisateur, actif } = dossier;
  const { enCours, erreur, lancer } = useAction();
  const annoncer = useAnnonce();
  const [type, setType] = useState<TypeContrat>(contrat.type_contrat);
  const [service, setService] = useState(String(contrat.service_id));

  function enregistrer(formulaire: HTMLFormElement) {
    const lire = new FormData(formulaire);
    const saisie: SaisieDossier = {
      poste: String(lire.get("poste")).trim(),
      service_id: Number(service),
      type_contrat: type,
      salaire: Number(lire.get("salaire")),
      solde: Number(lire.get("solde")),
      ...(type === "CDD" && { date_fin: String(lire.get("date_fin")) }),
    };
    const [role, motDePasse, connexion] = [lire.get("role") as Role, String(lire.get("mot_de_passe")), lire.get("actif") === "on"];
    const compte = {
      ...(role !== utilisateur.role && { role }),
      ...(motDePasse && { mot_de_passe: motDePasse }),
      ...(connexion !== actif && { actif: connexion }),
    };
    void lancer(async () => {
      await api.modifier(`/api/employes/${utilisateur.employe_id}`, saisie);
      if (Object.keys(compte).length) await api.modifier(`/api/utilisateurs/${utilisateur.employe_id}`, compte);
      annoncer(`Dossier de ${utilisateur.nom} enregistré.`);
      const champ = formulaire.elements.namedItem("mot_de_passe") as HTMLInputElement | null;
      if (champ) champ.value = "";
      surEnregistrement();
    });
  }

  // Les champs simples sont contrôlés par le navigateur (required, min, max) ; les règles restent au backend.
  return (
    <form
      className="formulaire"
      onSubmit={(e) => {
        e.preventDefault();
        if (!enCours) enregistrer(e.currentTarget);
      }}
    >
      <ChampTexte libelle="Poste" name="poste" required maxLength={100} defaultValue={contrat.poste} />
      <div className="champs-cote-a-cote">
        <ChampListe libelle="Service" options={services} value={service} onChange={(e) => setService(e.target.value)} />
        <ChampListe libelle="Contrat" options={CONTRATS} value={type} onChange={(e) => setType(e.target.value as TypeContrat)} />
      </div>
      {type === "CDD" && <ChampTexte libelle="Fin du contrat" name="date_fin" type="date" required min={contrat.date_embauche} defaultValue={contrat.date_fin ?? ""} />}
      <div className="champs-cote-a-cote">
        <ChampTexte libelle="Salaire (MAD)" name="salaire" type="number" required min={1} step={1} defaultValue={contrat.salaire} />
        <ChampTexte
          libelle="Jours de congé"
          name="solde"
          type="number"
          required
          min={0}
          step={0.5}
          defaultValue={soldes.find((s) => s.type_conge === "annuel")?.solde ?? 0}
        />
      </div>
      <h3>Compte</h3>
      <p>{utilisateur.email}</p>
      <div className="champs-cote-a-cote">
        <ChampListe libelle="Rôle" name="role" options={ROLES} defaultValue={utilisateur.role} />
        <ChampTexte
          libelle="Nouveau mot de passe"
          name="mot_de_passe"
          type="password"
          autoComplete="new-password"
          minLength={MOT_DE_PASSE_MIN}
          aide="Laissez vide pour garder l'actuel."
        />
      </div>
      <label className="case">
        <input type="checkbox" name="actif" defaultChecked={actif} /> Peut se connecter
      </label>
      {erreur && (
        <p className="texte-erreur" role="alert">
          {erreur}
        </p>
      )}
      <button type="submit" className="bouton" disabled={enCours}>
        {enCours ? "Enregistrement…" : "Enregistrer le dossier"}
      </button>
    </form>
  );
}

function Creation({ services, surFin }: { services: Record<string, string>; surFin: () => void }) {
  const { enCours, erreur, lancer } = useAction();
  const annoncer = useAnnonce();
  const naviguer = useNavigate();
  const [type, setType] = useState<TypeContrat>("CDI");
  const [embauche, setEmbauche] = useState(aujourdhui());

  function creer(formulaire: HTMLFormElement) {
    const lire = new FormData(formulaire);
    const texte = (champ: string) => String(lire.get(champ)).trim();
    const saisie: SaisieCompte = {
      prenom: texte("prenom"),
      nom: texte("nom"),
      email: texte("email"),
      mot_de_passe: String(lire.get("mot_de_passe")),
      role: texte("role") as Role,
      service_id: Number(texte("service_id")),
      poste: texte("poste"),
      type_contrat: type,
      date_embauche: embauche,
      salaire: Number(texte("salaire")),
      solde: Number(texte("solde")),
      ...(type === "CDD" && { date_fin: texte("date_fin") }),
    };
    void lancer(async () => {
      const { utilisateur } = await api.poster<{ utilisateur: { employe_id: number } }>("/api/utilisateurs", saisie);
      annoncer(`Compte de ${saisie.prenom} ${saisie.nom} créé.`);
      surFin();
      naviguer(`/gestion/employes/${utilisateur.employe_id}`, { replace: true });
    });
  }

  return (
    <form
      className="panneau formulaire"
      onSubmit={(e) => {
        e.preventDefault();
        if (!enCours) creer(e.currentTarget);
      }}
    >
      <h2>Nouvel employé</h2>
      <div className="champs-cote-a-cote">
        <ChampTexte libelle="Prénom" name="prenom" required maxLength={50} autoComplete="off" autoFocus />
        <ChampTexte libelle="Nom" name="nom" required maxLength={50} autoComplete="off" />
      </div>
      <ChampTexte libelle="Poste" name="poste" required maxLength={100} />
      <div className="champs-cote-a-cote">
        <ChampListe libelle="Service" name="service_id" required vide="Choisir un service" options={services} defaultValue="" />
        <ChampListe libelle="Contrat" options={CONTRATS} value={type} onChange={(e) => setType(e.target.value as TypeContrat)} />
      </div>
      <div className="champs-cote-a-cote">
        <ChampTexte libelle="Date d'embauche" type="date" required value={embauche} onChange={(e) => setEmbauche(e.target.value)} />
        {type === "CDD" && <ChampTexte libelle="Fin du contrat" name="date_fin" type="date" required min={embauche} />}
      </div>
      <div className="champs-cote-a-cote">
        <ChampTexte libelle="Salaire (MAD)" name="salaire" type="number" required min={1} step={1} />
        <ChampTexte libelle="Jours de congé" name="solde" type="number" required min={0} step={0.5} defaultValue={0} />
      </div>
      <h3>Compte</h3>
      <ChampTexte libelle="Adresse e-mail" name="email" type="email" required autoComplete="off" />
      <div className="champs-cote-a-cote">
        <ChampListe libelle="Rôle" name="role" options={ROLES} defaultValue="employe" />
        <ChampTexte
          libelle="Mot de passe provisoire"
          name="mot_de_passe"
          type="password"
          required
          minLength={MOT_DE_PASSE_MIN}
          autoComplete="new-password"
          aide={`${MOT_DE_PASSE_MIN} caractères au minimum.`}
        />
      </div>
      {erreur && (
        <p className="texte-erreur" role="alert">
          {erreur}
        </p>
      )}
      <button type="submit" className="bouton" disabled={enCours}>
        {enCours ? "Enregistrement…" : "Créer le compte"}
      </button>
    </form>
  );
}

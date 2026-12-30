import { useState } from "react";
import { Link, useParams } from "react-router";

import { api, avecFiltres } from "../../api/client";
import { useAction, useLecture } from "../../api/requetes";
import { useUtilisateur } from "../../api/session";
import type { DossierRH, LigneEmploye, SaisieDossier, Service, TypeContrat } from "../../api/types";
import { useAnnonce } from "../../composants/Annonces";
import { ChampListe, ChampTexte } from "../../composants/Champ";
import { CarteDemande } from "../../composants/Demandes";
import { EtatVide, Resultat } from "../../composants/Etats";
import { Page, Section } from "../../composants/Page";
import { Tableau, type Colonne } from "../../composants/Tableau";
import { lireChamp } from "../../outils/formulaires";
import { compter } from "../../outils/libelles";
import { FicheContrat, Soldes } from "./Dossier";

export const CONTRATS: Record<TypeContrat, string> = { CDI: "CDI", CDD: "CDD" };

/** Services de l'entreprise, au format d'une liste déroulante. */
export function useServices() {
  const lecture = useLecture<{ services: Service[] }>("/api/services");
  return Object.fromEntries((lecture.donnees?.services ?? []).map((service) => [service.id, service.nom]));
}

const COLONNES: Colonne<LigneEmploye>[] = [
  { titre: "Nom", valeur: (e) => <Link to={`/gestion/dossiers/${e.utilisateur.employe_id}`}>{e.utilisateur.nom}</Link> },
  { titre: "Poste", valeur: (e) => e.utilisateur.poste },
  { titre: "Service", valeur: (e) => e.utilisateur.service },
  { titre: "Contrat", valeur: (e) => e.type_contrat },
  { titre: "Solde", valeur: (e) => compter(e.solde, "jour"), nombre: true },
  { titre: "Compte", valeur: (e) => (e.actif ? "Actif" : "Désactivé") },
];

/** Liste des dossiers des employés. */
export function GestionDossiers() {
  const [recherche, setRecherche] = useState("");
  const [service, setService] = useState("");
  const services = useServices();
  const lecture = useLecture<{ employes: LigneEmploye[] }>(avecFiltres("/api/employes", { recherche: recherche.trim(), service_id: service }));
  return (
    <Page titre="Dossiers des employés">
      <div className="filtres" role="search" aria-label="Chercher un employé">
        <ChampTexte libelle="Nom ou poste" type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
        <ChampListe libelle="Service" vide="Tous les services" options={services} value={service} onChange={(e) => setService(e.target.value)} />
      </div>
      <Resultat lecture={lecture}>
        {({ employes }) =>
          employes.length ? (
            <Tableau
              legende="Employés"
              lignes={employes}
              cle={(e) => e.utilisateur.employe_id}
              colonnes={COLONNES}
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
    </Page>
  );
}

/** Dossier d'un employé, avec le formulaire de modification. */
export function GestionDossier() {
  const { id } = useParams();
  const moi = useUtilisateur();
  const lecture = useLecture<DossierRH>(`/api/employes/${id}`);
  const [modifie, setModifie] = useState(false);
  const cestMoi = moi.employe_id === Number(id);
  return (
    <Page
      titre={lecture.donnees?.utilisateur.nom ?? "Dossier"}
      intro={<Link to="/gestion/dossiers">Retour aux dossiers</Link>}
      actions={
        lecture.donnees &&
        !cestMoi &&
        !modifie && (
          <button type="button" className="bouton" onClick={() => setModifie(true)}>
            Modifier le dossier
          </button>
        )
      }
    >
      <Resultat lecture={lecture}>
        {(dossier) => (
          <>
            {cestMoi && <p>Votre dossier est modifiable seulement par un autre gestionnaire RH.</p>}
            {!dossier.actif && <p>Le compte de cette personne est désactivé.</p>}
            {modifie ? (
              <FormulaireDossier
                dossier={dossier}
                surFermer={() => setModifie(false)}
                surEnregistrement={() => {
                  setModifie(false);
                  lecture.relire();
                }}
              />
            ) : (
              <>
                <Section titre="Contrat">
                  <FicheContrat nom={dossier.utilisateur.nom} email={dossier.utilisateur.email} contrat={dossier.contrat} />
                </Section>
                <Section titre="Congés">
                  <Soldes soldes={dossier.soldes} />
                </Section>
              </>
            )}
            <Section titre="Demandes">
              {dossier.demandes.length ? (
                <ul className="liste">
                  {dossier.demandes.map((demande) => (
                    <li key={demande.id}>
                      <CarteDemande demande={demande} />
                    </li>
                  ))}
                </ul>
              ) : (
                <EtatVide titre="Aucune demande" />
              )}
            </Section>
          </>
        )}
      </Resultat>
    </Page>
  );
}

function FormulaireDossier({
  dossier,
  surFermer,
  surEnregistrement,
}: Readonly<{
  dossier: DossierRH;
  surFermer: () => void;
  surEnregistrement: () => void;
}>) {
  const { contrat, soldes, utilisateur } = dossier;
  const services = useServices();
  const { enCours, erreur, lancer } = useAction();
  const annoncer = useAnnonce();
  const [type, setType] = useState<TypeContrat>(contrat.type_contrat);
  const [service, setService] = useState(String(contrat.service_id));

  function enregistrer(formulaire: HTMLFormElement) {
    const lire = new FormData(formulaire);
    const saisie: SaisieDossier = {
      poste: lireChamp(lire, "poste").trim(),
      service_id: Number(service),
      type_contrat: type,
      salaire: Number(lire.get("salaire")),
      solde: Number(lire.get("solde")),
      ...(type === "CDD" && { date_fin: lireChamp(lire, "date_fin") }),
    };
    void lancer(async () => {
      await api.modifier(`/api/employes/${utilisateur.employe_id}`, saisie);
      annoncer(`Dossier de ${utilisateur.nom} enregistré.`);
      surEnregistrement();
    });
  }

  // Les champs simples sont contrôlés par le navigateur (required, min, max) ; les règles restent au backend.
  return (
    <Section titre="Modifier le dossier">
      <form
        className="formulaire"
        onSubmit={(e) => {
          e.preventDefault();
          if (!enCours) enregistrer(e.currentTarget);
        }}
      >
        <ChampTexte libelle="Poste" name="poste" required maxLength={100} defaultValue={contrat.poste} />
        <ChampListe libelle="Service" options={services} value={service} onChange={(e) => setService(e.target.value)} />
        <ChampListe libelle="Contrat" options={CONTRATS} value={type} onChange={(e) => setType(e.target.value as TypeContrat)} />
        {type === "CDD" && (
          <ChampTexte libelle="Fin du contrat" name="date_fin" type="date" required min={contrat.date_embauche} defaultValue={contrat.date_fin ?? ""} />
        )}
        <ChampTexte libelle="Salaire mensuel (MAD)" name="salaire" type="number" required min={1} step={1} defaultValue={contrat.salaire} />
        <ChampTexte
          libelle="Solde de congé annuel (jours)"
          name="solde"
          type="number"
          required
          min={0}
          step={0.5}
          defaultValue={soldes.find((s) => s.type_conge === "annuel")?.solde ?? 0}
        />
        {erreur && (
          <p className="texte-erreur" role="alert">
            {erreur}
          </p>
        )}
        <div className="actions">
          <button type="button" className="bouton bouton-secondaire" onClick={surFermer} disabled={enCours}>
            Annuler
          </button>
          <button type="submit" className="bouton" disabled={enCours}>
            {enCours ? "Enregistrement…" : "Enregistrer le dossier"}
          </button>
        </div>
      </form>
    </Section>
  );
}

import { useState } from "react";

import { avecFiltres } from "../../api/client";
import { useLecture } from "../../api/requetes";
import type { EntreeJournal, Sante, Statistiques } from "../../api/types";
import { ChampListe } from "../../composants/Champ";
import { EtatVide, Resultat } from "../../composants/Etats";
import { Page, Section } from "../../composants/Page";
import { Tableau } from "../../composants/Tableau";
import { ResultatOutil, Valeurs } from "../../composants/Valeurs";
import { ecrireMoment } from "../../outils/dates";
import { compter, ecrireDuree, nommerEtape, OUTILS } from "../../outils/libelles";

const PAR_PAGE = 20;

/** Tableau de contrôle de l'assistant : état des services, chiffres et journal des actions. */
export function ControleIA() {
  return (
    <Page titre="Contrôle de l'assistant" intro="Ce que l'assistant a fait, pour qui, et avec quel résultat.">
      <EtatServices />
      <Chiffres />
      <Journal />
    </Page>
  );
}

function EtatServices() {
  const lecture = useLecture<Sante>("/api/sante");
  return (
    <Section
      titre="État des services"
      actions={
        <button type="button" className="lien" onClick={lecture.relire} disabled={lecture.enCours}>
          Actualiser l'état
        </button>
      }
    >
      <Resultat lecture={lecture}>
        {({ service_ia, modele, index, mcp }) => (
          <ul className="chiffres">
            <Service nom="Service IA" actif={service_ia.disponible} detail={service_ia.disponible ? "" : "Lancez le service IA, puis actualisez."} />
            <Service nom="Modèle" actif={modele?.disponible ?? false} detail={modele?.nom ?? ""} />
            <Service nom="Index des documents" actif={index?.disponible ?? false} detail={index ? compter(index.fragments, "passage") : ""} />
            <Service nom="Serveur MCP" actif={mcp?.disponible ?? false} detail={mcp ? compter(mcp.outils.length, "outil") : ""} />
          </ul>
        )}
      </Resultat>
    </Section>
  );
}

function Service({ nom, actif, detail }: { nom: string; actif: boolean; detail: string }) {
  return (
    <li className="carte" data-actif={actif}>
      <span>{nom}</span>
      <strong className="chiffre">{actif ? "Disponible" : "Indisponible"}</strong>
      <span className="aide">{detail}</span>
    </li>
  );
}

function Chiffres() {
  const lecture = useLecture<Statistiques>("/api/journal/statistiques");
  return (
    <Section titre="Chiffres">
      <Resultat lecture={lecture}>
        {({ reponses, duree_mediane_ms, appels, taux_succes, par_outil, par_erreur }) => (
          <>
            <ul className="chiffres">
              <Chiffre nom="Réponses" valeur={reponses.toLocaleString("fr-FR")} />
              <Chiffre nom="Durée médiane d'une réponse" valeur={duree_mediane_ms === null ? "–" : ecrireDuree(duree_mediane_ms)} />
              <Chiffre nom="Appels d'outils" valeur={appels.toLocaleString("fr-FR")} />
              <Chiffre
                nom="Appels réussis"
                valeur={taux_succes === null ? "–" : taux_succes.toLocaleString("fr-FR", { style: "percent", maximumFractionDigits: 1 })}
              />
            </ul>
            {par_outil.length > 0 && (
              <Tableau
                legende="Appels par outil"
                lignes={par_outil}
                cle={(ligne) => ligne.outil}
                colonnes={[
                  { titre: "Outil", valeur: (ligne) => <code>{ligne.outil}</code> },
                  { titre: "Appels", valeur: (ligne) => ligne.appels, nombre: true },
                  { titre: "Échecs", valeur: (ligne) => ligne.echecs, nombre: true },
                ]}
              />
            )}
            {par_erreur.length > 0 && (
              <Tableau
                legende="Erreurs rencontrées"
                lignes={par_erreur}
                cle={(ligne) => ligne.code}
                colonnes={[
                  { titre: "Erreur", valeur: (ligne) => <code>{ligne.code}</code> },
                  { titre: "Nombre", valeur: (ligne) => ligne.nombre, nombre: true },
                ]}
              />
            )}
          </>
        )}
      </Resultat>
    </Section>
  );
}

function Chiffre({ nom, valeur }: { nom: string; valeur: string }) {
  return (
    <li className="carte">
      <span>{nom}</span>
      <strong className="chiffre">{valeur}</strong>
    </li>
  );
}

function Journal() {
  const [outil, setOutil] = useState("");
  const [succes, setSucces] = useState("");
  const [page, setPage] = useState(1);
  const lecture = useLecture<{ entrees: EntreeJournal[]; total: number }>(avecFiltres("/api/journal", { outil, succes, page }));
  return (
    <Section titre="Journal">
      <div className="filtres" role="search" aria-label="Filtrer le journal">
        <ChampListe
          libelle="Outil"
          vide="Tous les outils"
          options={Object.fromEntries(Object.keys(OUTILS).map((nom) => [nom, nom]))}
          value={outil}
          onChange={(e) => {
            setOutil(e.target.value);
            setPage(1);
          }}
        />
        <ChampListe
          libelle="Résultat"
          vide="Tous les résultats"
          options={{ true: "Réussis", false: "Échecs" }}
          value={succes}
          onChange={(e) => {
            setSucces(e.target.value);
            setPage(1);
          }}
        />
      </div>
      <Resultat lecture={lecture}>
        {({ entrees, total }) => {
          const pages = Math.max(1, Math.ceil(total / PAR_PAGE));
          if (!entrees.length)
            return (
              <EtatVide titre={outil || succes ? "Aucune action ne correspond à ces filtres" : "Aucune action pour le moment"}>
                <p>Chaque outil appelé par l'assistant est noté ici.</p>
              </EtatVide>
            );
          return (
            <>
              <Tableau
                legende="Actions de l'assistant"
                lignes={entrees}
                cle={(e) => e.id}
                colonnes={[
                  { titre: "Date", valeur: (e) => ecrireMoment(e.cree_le) },
                  { titre: "Employé", valeur: (e) => `${e.employe.nom} (${e.employe.service})` },
                  { titre: "Action", valeur: (e) => nommerEtape(e.outil, e.parametres.rubrique) },
                  { titre: "Résultat", valeur: (e) => <span className={e.succes ? "" : "texte-erreur"}>{e.succes ? "Réussi" : "Échec"}</span> },
                  {
                    titre: "Détails",
                    valeur: (e) => (
                      <details className="details">
                        <summary aria-label={`Détails de l'action ${e.id}`}>Voir</summary>
                        <p className="aide">Paramètres</p>
                        <Valeurs valeur={e.parametres} />
                        <p className="aide">Résultat</p>
                        <ResultatOutil resultat={e.resultat} />
                      </details>
                    ),
                  },
                ]}
              />
              {pages > 1 && (
                <nav className="actions" aria-label="Pages du journal">
                  <button type="button" className="bouton bouton-secondaire" disabled={page === 1} onClick={() => setPage(page - 1)}>
                    Page précédente
                  </button>
                  <span role="status">
                    Page {page} sur {pages}
                  </span>
                  <button type="button" className="bouton bouton-secondaire" disabled={page >= pages} onClick={() => setPage(page + 1)}>
                    Page suivante
                  </button>
                </nav>
              )}
            </>
          );
        }}
      </Resultat>
    </Section>
  );
}

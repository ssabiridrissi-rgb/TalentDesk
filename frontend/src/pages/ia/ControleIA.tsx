import { useState } from "react";

import { avecFiltres } from "../../api/client";
import { useLecture } from "../../api/requetes";
import type { EntreeJournal, Sante, Statistiques } from "../../api/types";
import { Carreau } from "../../composants/Carreau";
import { ChampListe } from "../../composants/Champ";
import { EtatVide, Resultat } from "../../composants/Etats";
import { Bascule, Page, Section } from "../../composants/Page";
import { type Colonne, Tableau } from "../../composants/Tableau";
import { ResultatOutil, Valeurs } from "../../composants/Valeurs";
import { ecrireMoment } from "../../outils/dates";
import { ACTIONS_OUTILS, compter, ecrireDuree, nommerEtape, resumerOutil } from "../../outils/libelles";

const PAR_PAGE = 20;
/** Au-delà, un carreau représente plusieurs appels : la ligne garde une longueur lisible. */
const CARREAUX_MAX = 60;

const nommerEchecs = (echecs: number) => (echecs ? compter(echecs, "échec") : "aucun échec");

function presenter({ reponses, duree_mediane_ms }: Statistiques): string {
  const phrases = [`L'assistant a donné ${compter(reponses, "réponse")}.`];
  if (duree_mediane_ms !== null) phrases.push(`Une réponse prend ${ecrireDuree(duree_mediane_ms)} en général.`);
  return phrases.join(" ");
}

function nommerFiltreEchecs(echecs: number): string {
  if (!echecs) return "Seulement les échecs";
  return echecs > 1 ? `Seulement les ${echecs} échecs` : "Seulement l'échec";
}

const COLONNES: Colonne<EntreeJournal>[] = [
  {
    titre: "Quand",
    valeur: (e) => (
      <span className="avec-carreau">
        <Carreau matiere={e.succes ? "conge" : "refus"} rang={e.id} petit /> {ecrireMoment(e.cree_le)}
      </span>
    ),
  },
  { titre: "Pour", valeur: (e) => <strong>{e.employe.nom}</strong> },
  { titre: "Action", valeur: (e) => nommerEtape(e.outil, e.parametres.rubrique) },
  { titre: "Résultat", valeur: (e) => <ResultatAction action={e} /> },
  { titre: "Détails", valeur: (e) => <DetailsAction action={e} /> },
];

function DetailsAction({ action }: Readonly<{ action: EntreeJournal }>) {
  return (
    <details className="details">
      <summary aria-label={`Détails de l'action ${action.id}`}>Voir</summary>
      <p className="aide">Paramètres</p>
      <Valeurs valeur={action.parametres} />
      <p className="aide">Résultat</p>
      <ResultatOutil resultat={action.resultat} />
    </details>
  );
}

function ResultatAction({ action }: Readonly<{ action: EntreeJournal }>) {
  const defaut = action.succes ? "Réussi" : "Échec";
  return <span className={action.succes ? "" : "texte-erreur"}>{resumerOutil(action.outil, action.resultat) || defaut}</span>;
}

/** Contrôle de l'assistant : ce qu'il a fait, pour qui, et avec quel résultat. */
export function ControleIA() {
  const lecture = useLecture<Statistiques>("/api/journal/statistiques");
  const chiffres = lecture.donnees;
  const echecs = chiffres?.par_outil.reduce((total, ligne) => total + ligne.echecs, 0) ?? 0;
  return (
    <Page
      onglet="Contrôle de l'IA"
      titre={chiffres?.appels ? `${compter(chiffres.appels, "outil utilisé", "outils utilisés")}, ${nommerEchecs(echecs)}.` : "Contrôle de l'IA"}
      intro={chiffres && presenter(chiffres)}
      outils={<EtatServices />}
    >
      <Section titre="Ce que l'agent a fait">
        <Resultat lecture={lecture}>
          {(chiffres) =>
            chiffres.par_outil.length ? <Appels chiffres={chiffres} /> : <EtatVide titre="Aucun outil appelé pour le moment" />
          }
        </Resultat>
      </Section>
      <Journal echecs={echecs} />
    </Page>
  );
}

/** Les quatre services dont l'assistant a besoin. */
function EtatServices() {
  const { donnees, erreur, enCours, relire } = useLecture<Sante>("/api/sante");
  const services: [string, boolean, string][] = donnees
    ? [
        ["Service IA", donnees.service_ia.disponible, ""],
        ["Modèle", donnees.modele?.disponible ?? false, donnees.modele?.nom ?? ""],
        ["Index", donnees.index?.disponible ?? false, donnees.index ? compter(donnees.index.fragments, "passage") : ""],
        ["Serveur MCP", donnees.mcp?.disponible ?? false, donnees.mcp ? compter(donnees.mcp.outils.length, "outil") : ""],
      ]
    : [];
  return (
    <div className="services">
      {erreur && <p role="alert">{erreur}</p>}
      <ul aria-label="État des services">
        {services.map(([nom, actif, detail], n) => (
          <li key={nom}>
            <Carreau matiere={actif ? "conge" : "refus"} rang={n} />
            <span>
              <strong>
                {nom} : {actif ? "en marche" : "arrêté"}
              </strong>
              <span>{detail}</span>
            </span>
          </li>
        ))}
      </ul>
      <button type="button" className="lien" onClick={relire} disabled={enCours}>
        Actualiser l'état
      </button>
    </div>
  );
}

/** Un carreau par appel. Les échecs sont rouges, au bout de la ligne, et comptés en toutes lettres. */
function Appels({ chiffres: { par_outil, par_erreur } }: Readonly<{ chiffres: Statistiques }>) {
  const parCarreau = Math.ceil(Math.max(...par_outil.map((ligne) => ligne.appels)) / CARREAUX_MAX);
  return (
    <>
      <ul className="appels">
        {par_outil.map(({ outil, appels, echecs }) => {
          const rouges = Math.ceil(echecs / parCarreau);
          const total = Math.max(Math.ceil(appels / parCarreau), rouges);
          return (
            <li key={outil}>
              <strong>{ACTIONS_OUTILS[outil] ?? outil}</strong>
              <span className="rangee" aria-hidden="true">
                {Array.from({ length: total }, (_, n) => (
                  <Carreau key={n} petit rang={n} matiere={n < total - rouges ? "conge" : "refus"} />
                ))}
              </span>
              <span>
                <strong className="chiffre">{appels.toLocaleString("fr-FR")}</strong>
                <span className="masque"> appels</span>
                {echecs > 0 && <span className="texte-erreur">{compter(echecs, "échec")}</span>}
              </span>
            </li>
          );
        })}
      </ul>
      <ul className="legende" aria-label="Légende">
        <li>
          <Carreau matiere="conge" petit /> {parCarreau > 1 ? `${parCarreau} appels réussis` : "Un appel réussi"}
        </li>
        <li>
          <Carreau matiere="refus" petit /> {parCarreau > 1 ? `Jusqu'à ${parCarreau} échecs` : "Un échec"}
        </li>
      </ul>
      {par_erreur.length > 0 && (
        <p className="aide">
          Causes des échecs : {par_erreur.map(({ code, nombre }) => `${code.toLowerCase().replaceAll("_", " ")} (${nombre})`).join(", ")}.
        </p>
      )}
    </>
  );
}

function Journal({ echecs }: Readonly<{ echecs: number }>) {
  const [outil, setOutil] = useState("");
  const [succes, setSucces] = useState<"" | "false">("");
  const [page, setPage] = useState(1);
  const lecture = useLecture<{ entrees: EntreeJournal[]; total: number }>(avecFiltres("/api/journal", { outil, succes, page }));
  return (
    <Section
      titre="Journal"
      actions={
        <div className="filtres" role="search" aria-label="Filtrer le journal">
          <ChampListe
            libelle="Outil"
            vide="Tous les outils"
            options={ACTIONS_OUTILS}
            value={outil}
            onChange={(e) => {
              setOutil(e.target.value);
              setPage(1);
            }}
          />
          <Bascule<"" | "false">
            libelle="Résultat"
            valeur={succes}
            surChoix={(choix) => {
              setSucces(choix);
              setPage(1);
            }}
            options={[
              ["", "Tout"],
              ["false", nommerFiltreEchecs(echecs)],
            ]}
          />
        </div>
      }
    >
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
                colonnes={COLONNES}
              />
              {pages > 1 && (
                <nav className="actions" aria-label="Pages du journal">
                  <button type="button" className="bouton bouton-secondaire" disabled={page === 1} onClick={() => setPage(page - 1)}>
                    Page précédente
                  </button>
                  <output>
                    Page {page} sur {pages}
                  </output>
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

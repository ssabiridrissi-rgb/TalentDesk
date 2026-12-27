import { useState } from "react";
import { useSearchParams } from "react-router";

import { avecFiltres } from "../../api/client";
import { useLecture } from "../../api/requetes";
import type { CalendrierEquipe, DemandeEquipe, DossierRH } from "../../api/types";
import { Attestation } from "../../composants/Attestation";
import { Carreau, choisirMatiere } from "../../composants/Carreau";
import { type Choix, Decision, listerJours, raconterAbsents } from "../../composants/Decision";
import { decrireDemande, MotStatut, useFiltresDemandes } from "../../composants/Demandes";
import { EtatVide, Resultat } from "../../composants/Etats";
import { ChoixSemaines, Legende, MurEquipe } from "../../composants/Mur";
import { Bascule, Page } from "../../composants/Page";
import { Tableau } from "../../composants/Tableau";
import { ajouterJours, aujourdhui, ecrireCourt, ecrireJour, trouverLundi } from "../../outils/dates";
import { useEcranEtroit } from "../../outils/ecran";
import { compter, donnerPrenom, ecrireDates, majuscule, nommerDemande } from "../../outils/libelles";

type Vue = "decider" | "toutes" | "calendrier";
type Decidee = { demande: DemandeEquipe; choix: Choix };

/** Les demandes côté RH : celles à décider, le suivi complet et le calendrier de toute l'entreprise. */
export function GestionDemandes() {
  const [parametres, setParametres] = useSearchParams();
  const vue = (parametres.get("vue") as Vue | null) ?? "decider";
  const lecture = useLecture<{ demandes: DemandeEquipe[] }>("/api/equipe/demandes?statut=en_attente");
  const attente = lecture.donnees?.demandes;
  return (
    <Page
      onglet="Demandes"
      titre={!attente ? "Demandes" : attente.length ? compter(attente.length, "demande attend.", "demandes attendent.") : "Tout est décidé."}
      outils={
        <Bascule<Vue>
          libelle="Afficher"
          valeur={vue}
          surChoix={(choix) => setParametres(choix === "decider" ? {} : { vue: choix })}
          options={[
            ["decider", "À décider"],
            ["toutes", "Toutes les demandes"],
            ["calendrier", "Calendrier"],
          ]}
        />
      }
    >
      {vue === "decider" && <Resultat lecture={lecture}>{({ demandes }) => <ADecider demandes={demandes} surDecision={lecture.relire} />}</Resultat>}
      {vue === "toutes" && <Toutes />}
      {vue === "calendrier" && <Calendrier />}
    </Page>
  );
}

function ADecider({ demandes, surDecision }: { demandes: DemandeEquipe[]; surDecision: () => void }) {
  const [choix, setChoix] = useState<number | null>(null);
  const [decidee, setDecidee] = useState<Decidee | null>(null);
  // La demande décidée quitte la liste du backend : on la garde à l'écran jusqu'à la suivante.
  const liste = decidee && !demandes.some((d) => d.id === decidee.demande.id) ? [decidee.demande, ...demandes] : demandes;
  const choisie = decidee?.demande ?? demandes.find((d) => d.id === choix) ?? demandes[0];
  const suivante = demandes.find((d) => d.id !== decidee?.demande.id);
  if (!choisie) {
    return (
      <EtatVide titre="Aucune demande à décider">
        <p>Les attestations, et les demandes des managers et du service RH, arrivent ici.</p>
      </EtatVide>
    );
  }
  function ouvrir(id: number) {
    setChoix(id);
    setDecidee(null);
  }
  return (
    <div className="deux-colonnes colonnes-liste">
      <ul className="demandes demandes-serrees" aria-label="Demandes à décider">
        {liste.map((demande) => {
          const faite = decidee?.demande.id === demande.id ? decidee.choix : null;
          return (
            <li key={demande.id}>
              <button type="button" className="demande" aria-pressed={demande.id === choisie.id} onClick={() => demande.id !== choisie.id && ouvrir(demande.id)}>
                <Carreau matiere={choisirMatiere(demande.type, faite ?? "en_attente")} rang={demande.id} mouvement={faite === "validee" ? "cuisson" : undefined} />
                <span className="demande-texte">
                  <strong>{demande.employe.nom}</strong>
                  <span>{decrireDemande(demande)}</span>
                </span>
                {faite && <MotStatut statut={faite} />}
              </button>
            </li>
          );
        })}
      </ul>
      <Detail
        key={choisie.id}
        demande={choisie}
        choix={decidee?.choix ?? null}
        surDecision={(resultat) => {
          setDecidee({ demande: choisie, choix: resultat });
          surDecision();
        }}
        surSuivante={suivante && decidee ? () => ouvrir(suivante.id) : undefined}
      />
    </div>
  );
}

function Detail({
  demande,
  choix,
  surDecision,
  surSuivante,
}: {
  demande: DemandeEquipe;
  choix: Choix | null;
  surDecision: (choix: Choix) => void;
  surSuivante?: () => void;
}) {
  const attestation = demande.type === "attestation";
  const dossier = useLecture<DossierRH>(`/api/employes/${demande.employe.id}`);
  const scellee = dossier.donnees?.demandes.find((d) => d.id === demande.id);
  const solde = dossier.donnees?.soldes.find((s) => s.type_conge === "annuel");
  const jours = listerJours(demande);
  return (
    <section className="section" aria-label="Demande choisie">
      <h2>{nommerDemande(demande)}</h2>
      <p className="aide">
        {demande.employe.nom}, service {demande.employe.service}. Demande {demande.numero} du {ecrireJour(demande.creee_le)}.
        {demande.motif && ` Motif : ${demande.motif}.`}
      </p>
      {attestation ? (
        <Resultat lecture={dossier}>
          {({ contrat, utilisateur }) => (
            <Attestation
              type={demande.sous_type}
              nom={utilisateur.nom}
              contrat={contrat}
              signature={
                choix === "validee" && scellee?.attestation
                  ? { code: scellee.attestation.code, date: scellee.attestation.emise_le, par: scellee.decision?.validateur ?? "Service RH" }
                  : null
              }
            />
          )}
        </Resultat>
      ) : (
        <>
          <p className="grande-phrase">{majuscule(ecrireDates(demande.type, demande.dates))}</p>
          <span className="rangee rangee-jours" aria-hidden="true">
            {jours.map((jour, n) => (
              <Carreau
                key={jour}
                matiere={choisirMatiere(demande.type, choix ?? "en_attente")}
                rang={n}
                mouvement={choix === "validee" ? "cuisson" : undefined}
                delai={n * 110}
              >
                <span className="numero">{Number(jour.slice(8))}</span>
              </Carreau>
            ))}
          </span>
          <ul className="points">
            <li>{compter(demande.nombre_jours, "jour ouvré", "jours ouvrés")}</li>
            {demande.sous_type === "annuel" && solde && !choix && (
              <li>
                Solde : {compter(solde.solde, "jour")}. Il en restera {(solde.solde - demande.nombre_jours).toLocaleString("fr-FR")}.
              </li>
            )}
            <li>{raconterAbsents(demande)}</li>
          </ul>
        </>
      )}
      {choix ? (
        <div className="actions">
          <p role="status">
            <strong>{choix === "refusee" ? "Demande refusée." : attestation ? "Attestation signée." : "Demande validée."}</strong> {donnerPrenom(demande.employe.nom)} voit
            déjà votre réponse.
          </p>
          {surSuivante && (
            <button type="button" className="bouton" onClick={surSuivante}>
              Voir la demande suivante
            </button>
          )}
        </div>
      ) : (
        <Decision
          demande={demande}
          verbe={attestation ? "Poser le sceau" : "Valider la demande"}
          surDecision={(resultat) => {
            dossier.relire();
            surDecision(resultat);
          }}
        />
      )}
    </section>
  );
}

function Toutes() {
  const { filtres, champs, effacer } = useFiltresDemandes();
  const lecture = useLecture<{ demandes: DemandeEquipe[] }>(avecFiltres("/api/demandes/toutes", filtres));
  return (
    <>
      {champs}
      <Resultat lecture={lecture}>
        {({ demandes }) =>
          demandes.length ? (
            <>
              <p role="status">{compter(demandes.length, "demande")}</p>
              <Tableau
                legende="Toutes les demandes"
                lignes={demandes}
                cle={(d) => d.id}
                colonnes={[
                  { titre: "Employé", valeur: (d) => <AvecCarreau demande={d} /> },
                  { titre: "Demande", valeur: (d) => `${nommerDemande(d)} (${d.numero})` },
                  { titre: "Dates", valeur: (d) => ecrireDates(d.type, d.dates) },
                  { titre: "Jours", valeur: (d) => d.nombre_jours || "–", nombre: true },
                  { titre: "Créée le", valeur: (d) => ecrireCourt(d.creee_le) },
                  { titre: "Statut", valeur: (d) => <MotStatut statut={d.statut} /> },
                  {
                    titre: "Validateur",
                    valeur: (d) =>
                      d.decision ? `${d.decision.validateur}${d.decision.commentaire ? ` : « ${d.decision.commentaire} »` : ""}` : d.validateur,
                  },
                ]}
              />
            </>
          ) : (
            <EtatVide titre="Aucune demande ne correspond à ces filtres">
              <button type="button" className="bouton bouton-secondaire" onClick={effacer}>
                Effacer les filtres
              </button>
            </EtatVide>
          )
        }
      </Resultat>
    </>
  );
}

const AvecCarreau = ({ demande }: { demande: DemandeEquipe }) => (
  <span className="avec-carreau">
    <Carreau matiere={choisirMatiere(demande.type, demande.statut)} rang={demande.id} petit />
    <strong>{demande.employe.nom}</strong>
  </span>
);

function Calendrier() {
  const semaines = useEcranEtroit() ? 1 : 5;
  const [debut, setDebut] = useState(trouverLundi(aujourdhui()));
  const fin = ajouterJours(debut, 7 * semaines - 3);
  const lecture = useLecture<CalendrierEquipe>(`/api/equipe/calendrier?date_debut=${debut}&date_fin=${fin}`);
  return (
    <>
      <ChoixSemaines debut={debut} semaines={semaines} surChoix={setDebut} />
      <Resultat lecture={lecture}>{(equipe) => <MurEquipe equipe={equipe} debut={debut} semaines={semaines} />}</Resultat>
      <Legende equipe />
    </>
  );
}

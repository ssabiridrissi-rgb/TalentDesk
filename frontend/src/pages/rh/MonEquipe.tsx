import { useState } from "react";

import { useLecture } from "../../api/requetes";
import type { CalendrierEquipe, DemandeEquipe } from "../../api/types";
import { Carreau, choisirMatiere } from "../../composants/Carreau";
import { cadrer, type Choix, Decision, listerJours, raconterAbsents } from "../../composants/Decision";
import { decrireDemande, LigneDemande } from "../../composants/Demandes";
import { EtatVide, Resultat } from "../../composants/Etats";
import { ChoixSemaines, Legende, MurEquipe } from "../../composants/Mur";
import { BarreAction, Page, Section } from "../../composants/Page";
import { ajouterJours, aujourdhui } from "../../outils/dates";
import { useEcranEtroit } from "../../outils/ecran";
import { compter, donnerPrenom, ecrireDates, TYPES_DEMANDE } from "../../outils/libelles";

const HISTORIQUE_VISIBLE = 6;

/** Le manager décide en voyant qui sera là : demandes, calendrier et boutons sur une seule page. */
export function MonEquipe() {
  const semaines = useEcranEtroit() ? 1 : 5;
  const lecture = useLecture<{ demandes: DemandeEquipe[] }>("/api/equipe/demandes");
  const [choix, setChoix] = useState<number | null>(null);
  const [decidee, setDecidee] = useState<{ demande: DemandeEquipe; choix: Choix } | null>(null);
  // Semaine choisie avec les flèches ; sinon le calendrier suit la demande.
  const [semaine, setSemaine] = useState<string | null>(null);
  const [tout, setTout] = useState(false);

  const demandes = lecture.donnees?.demandes ?? [];
  const attente = demandes.filter((d) => d.statut === "en_attente" && d.id !== decidee?.demande.id).reverse();
  const historique = demandes.filter((d) => d.statut !== "en_attente");
  const choisie = decidee ? null : (attente.find((d) => d.id === choix) ?? attente[0] ?? null);
  const regardee = decidee?.demande ?? choisie;

  const debut = semaine ?? cadrer(regardee?.dates[0], aujourdhui(), semaines > 1 ? 2 : 0);
  const fin = ajouterJours(debut, 7 * semaines - 3);
  const calendrier = useLecture<CalendrierEquipe>(lecture.donnees ? `/api/equipe/calendrier?date_debut=${debut}&date_fin=${fin}` : null);

  function regarder(id: number | null) {
    setChoix(id);
    setDecidee(null);
    setSemaine(null);
  }

  return (
    <Page
      onglet="Mon équipe"
      titre={
        !lecture.donnees
          ? "Mon équipe"
          : attente.length
            ? compter(attente.length, "demande attend.", "demandes attendent.")
            : "Tout est décidé."
      }
      outils={
        attente.length > 0 && (
          <ul className="a-decider" aria-label="Demandes à décider">
            {attente.map((demande, n) => (
              <li key={demande.id}>
                <button type="button" aria-pressed={demande.id === choisie?.id} onClick={() => regarder(demande.id)}>
                  <Carreau matiere={choisirMatiere(demande.type, demande.statut)} rang={n + 1} />
                  <span>
                    <strong>{donnerPrenom(demande.employe.nom)}</strong>
                    <span>
                      {TYPES_DEMANDE[demande.type]}, {ecrireDates(demande.type, demande.dates).replace(/^(du|les?) /, "")}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )
      }
    >
      <ChoixSemaines debut={debut} semaines={semaines} surChoix={setSemaine} />
      <Resultat lecture={calendrier}>
        {(equipe) =>
          equipe.employes.length ? (
            <MurEquipe
              equipe={equipe}
              debut={debut}
              semaines={semaines}
              choisie={choisie && { employe: choisie.employe.nom, jours: listerJours(choisie) }}
              cuite={decidee?.choix === "validee" ? { employe: decidee.demande.employe.nom, jours: listerJours(decidee.demande) } : null}
            />
          ) : (
            <EtatVide titre="Aucune personne dans cette équipe" />
          )
        }
      </Resultat>
      <Legende equipe />

      <Section titre="Déjà décidé">
        <Resultat lecture={lecture}>
          {() =>
            historique.length ? (
              <>
                <ul className="demandes">
                  {historique.slice(0, tout ? undefined : HISTORIQUE_VISIBLE).map((demande) => (
                    <li key={demande.id}>
                      <LigneDemande demande={demande} qui={donnerPrenom(demande.employe.nom)} />
                    </li>
                  ))}
                </ul>
                {historique.length > HISTORIQUE_VISIBLE && !tout && (
                  <button type="button" className="lien" onClick={() => setTout(true)}>
                    Voir les {historique.length} décisions
                  </button>
                )}
              </>
            ) : (
              <EtatVide titre="Aucune décision pour le moment" />
            )
          }
        </Resultat>
      </Section>

      {choisie && (
        <BarreAction
          phrase={`${donnerPrenom(choisie.employe.nom)} : ${decrireDemande(choisie)}`}
          suite={[compter(choisie.nombre_jours, "jour") + ".", raconterAbsents(choisie), calendrier.donnees && compterPresents(choisie, calendrier.donnees), choisie.motif && `Motif : ${choisie.motif}.`]
            .filter(Boolean)
            .join(" ")}
        >
          <Decision
            key={choisie.id}
            demande={choisie}
            verbe={`Valider pour ${donnerPrenom(choisie.employe.nom)}`}
            surDecision={(resultat) => {
              // Le calendrier garde la même semaine : on voit les carreaux changer.
              setSemaine(debut);
              setDecidee({ demande: choisie, choix: resultat });
              lecture.relire();
              calendrier.relire();
            }}
          />
        </BarreAction>
      )}
      {decidee && (
        <BarreAction
          phrase={decidee.choix === "validee" ? "C'est émaillé." : "Demande refusée."}
          suite={`${donnerPrenom(decidee.demande.employe.nom)} voit déjà votre réponse. Demande ${decidee.demande.numero} ${decidee.choix === "validee" ? "validée" : "refusée"}.`}
        >
          {attente.length > 0 && (
            <button type="button" className="bouton" onClick={() => regarder(attente[0].id)}>
              Voir la demande suivante
            </button>
          )}
        </BarreAction>
      )}
    </Page>
  );
}

/** « Vous serez 2 sur 4 au plus bas. » Le télétravail ne compte pas comme une absence. */
function compterPresents(demande: DemandeEquipe, { employes }: CalendrierEquipe): string {
  if (demande.type === "teletravail" || !employes.length) return "";
  const absents = listerJours(demande).map(
    (jour) => employes.filter((e) => e.absences.some((a) => a.type !== "teletravail" && a.jours.includes(jour))).length,
  );
  return `L'équipe sera à ${employes.length - Math.max(0, ...absents)} sur ${employes.length} au plus bas.`;
}

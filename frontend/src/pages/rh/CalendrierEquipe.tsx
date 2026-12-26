import { useState } from "react";

import { useLecture } from "../../api/requetes";
import type { CalendrierEquipe as Donnees } from "../../api/types";
import { EtatVide, Resultat } from "../../composants/Etats";
import { ChoixMois, Legende } from "../../composants/GrilleMois";
import { Page } from "../../composants/Page";
import { aujourdhui, ecrireLong, ecrireMois, estWeekend, joursDuMois, versDate } from "../../outils/dates";
import { STATUTS, TYPES_DEMANDE } from "../../outils/libelles";

/** Une ligne par personne, une colonne par jour : on voit d'un coup d'œil qui est absent. */
export function CalendrierEquipe() {
  const [mois, setMois] = useState(aujourdhui().slice(0, 7));
  const jours = joursDuMois(mois);
  const lecture = useLecture<Donnees>(`/api/equipe/calendrier?date_debut=${jours[0]}&date_fin=${jours[jours.length - 1]}`);
  return (
    <Page titre="Calendrier d'équipe">
      <ChoixMois mois={mois} surChoix={setMois} />
      <Legende />
      <Resultat lecture={lecture}>
        {({ employes, feries }) => {
          if (!employes.length) return <EtatVide titre="Aucune personne dans cette équipe" />;
          const nomsFeries = new Map(feries.map((ferie) => [ferie.date, ferie.nom]));
          return (
            <div className="defilement" role="region" aria-label="Absences de l'équipe" tabIndex={0}>
              <table className="grille-equipe">
                <caption className="masque">Absences en {ecrireMois(mois)}</caption>
                <thead>
                  <tr>
                    <th scope="col">Nom</th>
                    {jours.map((jour) => (
                      <th
                        key={jour}
                        scope="col"
                        title={nomsFeries.get(jour)}
                        aria-label={[ecrireLong(jour), nomsFeries.get(jour)].filter(Boolean).join(", ")}
                        data-weekend={estWeekend(jour) ? "" : undefined}
                        data-ferie={nomsFeries.has(jour) ? "" : undefined}
                        data-aujourdhui={jour === aujourdhui() ? "" : undefined}
                      >
                        {versDate(jour).getDate()}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {employes.map((employe) => (
                    <tr key={employe.id}>
                      <th scope="row">{employe.nom}</th>
                      {jours.map((jour) => {
                        const absence = employe.absences.find((a) => a.jours.includes(jour));
                        const texte = absence && `${TYPES_DEMANDE[absence.type]}, ${STATUTS[absence.statut].toLowerCase()}`;
                        return (
                          <td
                            key={jour}
                            title={texte}
                            data-nature={absence?.type}
                            data-statut={absence?.statut}
                            data-weekend={estWeekend(jour) ? "" : undefined}
                            data-ferie={nomsFeries.has(jour) ? "" : undefined}
                          >
                            {absence && (
                              <>
                                <span aria-hidden="true">{TYPES_DEMANDE[absence.type][0]}</span>
                                <span className="masque">{texte}</span>
                              </>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }}
      </Resultat>
    </Page>
  );
}

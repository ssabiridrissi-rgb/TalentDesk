import { useState } from "react";

import { useLecture } from "../../api/requetes";
import type { Calendrier as Donnees, Demande } from "../../api/types";
import { CarteDemande } from "../../composants/Demandes";
import { EtatVide, Resultat } from "../../composants/Etats";
import { ChoixMois, GrilleMois, Legende, type Marque } from "../../composants/GrilleMois";
import { Page, Section } from "../../composants/Page";
import { ajouterJours, aujourdhui, decalerMois, ecrireLong, estWeekend, listerPeriode } from "../../outils/dates";

/** Relie chaque jour à l'absence qui le couvre. Le week-end n'est pas décompté : il n'est pas marqué. */
export function marquerAbsences(absences: Demande[]): Map<string, Marque> {
  const marques = new Map<string, Marque>();
  for (const { type, statut, dates } of absences) {
    if (!dates.length || (statut !== "validee" && statut !== "en_attente")) continue;
    const jours = type === "teletravail" ? dates : listerPeriode(dates[0], dates[dates.length - 1]);
    for (const jour of jours) if (!estWeekend(jour)) marques.set(jour, { nature: type, statut });
  }
  return marques;
}

/** Calendrier personnel : absences et jours fériés, mois par mois. */
export function Calendrier() {
  const [mois, setMois] = useState(aujourdhui().slice(0, 7));
  const fin = ajouterJours(`${decalerMois(mois, 1)}-01`, -1);
  const lecture = useLecture<Donnees>(`/api/calendrier?date_debut=${mois}-01&date_fin=${fin}`);
  return (
    <Page titre="Mon calendrier">
      <ChoixMois mois={mois} surChoix={setMois} />
      <Resultat lecture={lecture}>
        {({ feries, absences }) => {
          const actives = absences.filter((a) => a.statut === "validee" || a.statut === "en_attente");
          return (
            <>
              <GrilleMois mois={mois} feries={feries} marques={marquerAbsences(actives)} />
              <Legende />
              <Section titre="Ce mois-ci">
                {feries.length > 0 && (
                  <ul>
                    {feries.map((ferie) => (
                      <li key={ferie.date}>
                        {ferie.nom}, {ecrireLong(ferie.date)}
                      </li>
                    ))}
                  </ul>
                )}
                {actives.length ? (
                  <ul className="liste">
                    {actives.map((absence) => (
                      <li key={absence.id}>
                        <CarteDemande demande={absence} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EtatVide titre="Aucune absence ce mois-ci" />
                )}
              </Section>
            </>
          );
        }}
      </Resultat>
    </Page>
  );
}

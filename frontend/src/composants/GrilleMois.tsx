import type { Ferie, Statut, TypeDemande } from "../api/types";
import { aujourdhui, decalerMois, ecrireLong, ecrireMois, estWeekend, joursDuMois, versDate } from "../outils/dates";
import { STATUTS, TYPES_DEMANDE } from "../outils/libelles";

export type Marque = { nature: TypeDemande; statut: Statut };

/** Boutons « mois précédent » et « mois suivant ». */
export function ChoixMois({ mois, surChoix }: Readonly<{ mois: string; surChoix: (mois: string) => void }>) {
  return (
    <div className="choix-mois">
      <button type="button" className="bouton bouton-secondaire" onClick={() => surChoix(decalerMois(mois, -1))} aria-label="Mois précédent">
        ‹
      </button>
      <strong aria-live="polite">{ecrireMois(mois)}</strong>
      <button type="button" className="bouton bouton-secondaire" onClick={() => surChoix(decalerMois(mois, 1))} aria-label="Mois suivant">
        ›
      </button>
    </div>
  );
}

type Props = {
  mois: string;
  feries?: Ferie[];
  /** Absences déjà enregistrées, jour par jour. */
  marques?: Map<string, Marque>;
  /** Jours de la saisie en cours. */
  choisis?: Set<string>;
  /** Avec cette fonction, chaque jour travaillé devient un bouton. */
  surChoix?: (jour: string) => void;
};

const JOURS_SEMAINE = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];

/**
 * Un mois, un carreau par jour. Le style lit seulement les attributs data- :
 * data-nature, data-statut, data-ferie, data-weekend, data-choisi, data-aujourdhui.
 */
export function GrilleMois({ mois, feries = [], marques, choisis, surChoix }: Readonly<Props>) {
  const nomsFeries = new Map(feries.map((ferie) => [ferie.date, ferie.nom]));
  const jours = joursDuMois(mois);
  const vides = (versDate(jours[0]).getDay() + 6) % 7;
  const cases = [...new Array<null>(vides).fill(null), ...jours];
  const semaines = Array.from({ length: Math.ceil(cases.length / 7) }, (_, n) => cases.slice(n * 7, n * 7 + 7));

  return (
    <table className="grille-mois">
      <caption className="masque">{ecrireMois(mois)}</caption>
      <thead>
        <tr>
          {JOURS_SEMAINE.map((nom) => (
            <th key={nom} scope="col">
              <abbr title={nom}>{nom.slice(0, 3)}</abbr>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {semaines.map((semaine) => (
          <tr key={semaine.find(Boolean)}>
            {JOURS_SEMAINE.map((nom, i) => {
              const jour = semaine[i];
              if (!jour) return <td key={nom} />;
              const marque = marques?.get(jour);
              const ferie = nomsFeries.get(jour);
              const choisi = choisis?.has(jour) ?? false;
              const details = [ferie && `férié : ${ferie}`, marque && `${TYPES_DEMANDE[marque.nature]}, ${STATUTS[marque.statut].toLowerCase()}`].filter(Boolean);
              const possible = surChoix && !ferie && !estWeekend(jour) && jour >= aujourdhui();
              return (
                <td
                  key={nom}
                  title={details.join(" · ") || undefined}
                  data-nature={marque?.nature}
                  data-statut={marque?.statut}
                  data-ferie={ferie ? "" : undefined}
                  data-weekend={estWeekend(jour) ? "" : undefined}
                  data-choisi={choisi ? "" : undefined}
                  data-aujourdhui={jour === aujourdhui() ? "" : undefined}
                >
                  {possible ? (
                    <button
                      type="button"
                      aria-pressed={choisi}
                      aria-label={[ecrireLong(jour), ...details].join(", ")}
                      onClick={() => surChoix(jour)}
                    >
                      {versDate(jour).getDate()}
                    </button>
                  ) : (
                    <>
                      <span>{versDate(jour).getDate()}</span>
                      {(details.length > 0 || choisi) && (
                        <span className="masque">{[...details, choisi && "dans votre demande"].filter(Boolean).join(", ")}</span>
                      )}
                    </>
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Explique les couleurs du calendrier. */
export function Legende() {
  return (
    <ul className="legende">
      {Object.entries(TYPES_DEMANDE)
        .filter(([type]) => type !== "attestation")
        .map(([type, nom]) => (
          <li key={type}>
            <span className="carreau" data-nature={type} data-statut="validee" aria-hidden="true" /> {nom}
          </li>
        ))}
      <li>
        <span className="carreau" data-nature="conge" data-statut="en_attente" aria-hidden="true" /> En attente
      </li>
      <li>
        <span className="carreau" data-ferie="" aria-hidden="true" /> Jour férié
      </li>
    </ul>
  );
}

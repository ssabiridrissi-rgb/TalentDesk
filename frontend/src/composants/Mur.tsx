import { type KeyboardEvent, useMemo, useState } from "react";

import type { CalendrierEquipe, Demande, Ferie, Statut, TypeDemande } from "../api/types";
import { useEcranEtroit } from "../outils/ecran";
import { ajouterJours, aujourdhui, decalerMois, ecrireJour, ecrireMois, ecrirePeriode, estWeekend, joursDuMois, listerPeriode, trouverLundi, versDate } from "../outils/dates";
import { donnerPrenom, majuscule, STATUTS, TYPES_DEMANDE } from "../outils/libelles";
import { Carreau, CarreauBouton, choisirMatiere, type Matiere } from "./Carreau";

/** Ce qui est déjà prévu un jour donné. `texte` remplace le nom du type, par exemple par le titre d'une formation. */
export type Marque = { nature: TypeDemande; statut: Statut; texte?: string };

/** Relie chaque jour à l'absence qui le couvre. Le week-end n'est pas décompté : il n'est pas marqué. */
export function marquerAbsences(absences: Demande[]): Map<string, Marque> {
  const marques = new Map<string, Marque>();
  for (const { type, statut, dates } of absences) {
    if (!dates.length || (statut !== "validee" && statut !== "en_attente")) continue;
    const jours = type === "teletravail" ? dates : listerPeriode(dates[0], dates.at(-1)!);
    for (const jour of jours) if (!estWeekend(jour)) marques.set(jour, { nature: type, statut });
  }
  return marques;
}

type Mur = {
  feries: Ferie[];
  marques: Map<string, Marque>;
  /** Jours de la saisie en cours, soulevés du mur. */
  choisis?: Set<string>;
  /** Aspect des jours choisis. */
  matiereChoisie?: Matiere;
  /** Jours qui viennent d'être posés : ils tombent sur le mur. */
  poses?: string[];
  /** Avec cette fonction, chaque jour travaillé à venir devient un bouton. */
  surChoix?: (jour: string) => void;
  /** true si on peut aussi choisir un jour déjà pris. */
  superposer?: boolean;
};

const JOURS_SEMAINE = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];

/** Carreau d'un jour qui n'est pas choisi. */
function choisirCarreau(jour: string, ferie?: string, marque?: Marque): Matiere {
  if (ferie) return "ferie";
  if (marque) return choisirMatiere(marque.nature, marque.statut);
  return estWeekend(jour) ? "repos" : "ouvre";
}

/** « Congé, en attente ». */
const nommerAbsence = (type: TypeDemande, statut: Statut) => `${TYPES_DEMANDE[type]}, ${STATUTS[statut].toLowerCase()}`;

/** Le jour en toutes lettres, pour l'infobulle et les lecteurs d'écran. */
function direJour(jour: string, ferie?: string, marque?: Marque): string {
  const parties = [ecrireJour(jour, true)];
  if (jour === aujourdhui()) parties.push("aujourd'hui");
  if (ferie) parties.push(`férié : ${ferie}`);
  if (marque) parties.push(marque.texte ?? nommerAbsence(marque.nature, marque.statut));
  return parties.join(", ");
}

/**
 * Prépare l'affichage de chaque jour. `vertical` dit où mène la ligne du dessus ou du dessous.
 * Au clavier, tout le mur ne compte que pour un arrêt : les flèches vont ensuite de jour en jour.
 */
function useJours(
  { feries, marques, choisis, matiereChoisie = "conge", poses = [], surChoix, superposer = false }: Mur,
  jours: string[],
  vertical: (jour: string, sens: 1 | -1) => string,
) {
  const nomsFeries = useMemo(() => new Map(feries.map((ferie) => [ferie.date, ferie.nom])), [feries]);
  const [dernier, setDernier] = useState<string | null>(null);
  const libre = (jour: string) =>
    surChoix !== undefined && jour >= aujourdhui() && !estWeekend(jour) && !nomsFeries.has(jour) && (superposer || !marques.has(jour));
  const arret = dernier && jours.includes(dernier) && libre(dernier) ? dernier : jours.find(libre);

  function dessiner(jour: string, rang: number, numerote: boolean) {
    const marque = marques.get(jour);
    const ferie = nomsFeries.get(jour);
    const choisi = Boolean(choisis?.has(jour)) && !ferie && !estWeekend(jour) && (superposer || !marque);
    const matiere = choisi ? matiereChoisie : choisirCarreau(jour, ferie, marque);
    const dit = direJour(jour, ferie, marque);
    const pose = poses.indexOf(jour);
    const attributs = {
      matiere,
      rang,
      title: dit,
      ...(pose >= 0 && marque && { mouvement: "pose" as const, delai: pose * 110 }),
      "data-choisi": choisi || undefined,
      "data-passe": jour < aujourdhui() || undefined,
      "data-aujourdhui": jour === aujourdhui() || undefined,
      "data-nature": marque?.nature,
      "data-statut": marque?.statut,
      "data-fonce": ["conge", "formation"].includes(matiere) || undefined,
    };
    const contenu = (
      <>
        {numerote && (
          <span className="numero" aria-hidden="true">
            {versDate(jour).getDate()}
          </span>
        )}
        {marque && !choisi && (
          <span className="lettre" aria-hidden="true">
            {TYPES_DEMANDE[marque.nature][0]}
          </span>
        )}
      </>
    );
    if (libre(jour)) {
      return (
        <CarreauBouton
          {...attributs}
          data-jour={jour}
          aria-label={dit}
          aria-pressed={choisi}
          tabIndex={jour === arret ? 0 : -1}
          onFocus={() => setDernier(jour)}
          onClick={() => surChoix!(jour)}
          onKeyDown={deplacer}
        >
          {contenu}
        </CarreauBouton>
      );
    }
    return (
      <Carreau {...attributs} aria-hidden={undefined}>
        <span className="masque">{dit}</span>
        {contenu}
      </Carreau>
    );
  }

  /** Flèches du clavier, sur le jour qui a le focus. */
  function deplacer(evenement: KeyboardEvent<HTMLButtonElement>) {
    const depart = evenement.currentTarget.dataset.jour;
    const suivant: Record<string, (jour: string) => string> = {
      ArrowRight: (jour) => ajouterJours(jour, 1),
      ArrowLeft: (jour) => ajouterJours(jour, -1),
      ArrowDown: (jour) => vertical(jour, 1),
      ArrowUp: (jour) => vertical(jour, -1),
    };
    const avancer = suivant[evenement.key];
    if (!depart || !avancer) return;
    evenement.preventDefault();
    // Les week-ends, jours fériés et jours déjà pris sont sautés.
    let jour = avancer(depart);
    while (jours.includes(jour) && !libre(jour)) jour = avancer(jour);
    evenement.currentTarget.closest("table")?.querySelector<HTMLElement>(`[data-jour="${jour}"]`)?.focus();
  }

  return dessiner;
}

/** Même jour, un mois plus loin. Le 31 mars mène au 30 avril. */
function sauterMois(jour: string, sens: 1 | -1): string {
  const jours = joursDuMois(decalerMois(jour.slice(0, 7), sens));
  return jours[Math.min(Number(jour.slice(8)), jours.length) - 1];
}

const sauterSemaine = (jour: string, sens: 1 | -1) => ajouterJours(jour, 7 * sens);

/** Plusieurs mois sur un seul mur : une ligne par mois, une colonne par jour. */
export function MurAnnee({ mois, ...mur }: Mur & { mois: string[] }) {
  const jours = useMemo(() => mois.flatMap(joursDuMois), [mois.join()]);
  const dessiner = useJours(mur, jours, sauterMois);
  const numeros = Array.from({ length: 31 }, (_, n) => n + 1);
  return (
    <div className="defilement">
      <table className="mur mur-annee">
        <caption className="masque">
          De {ecrireMois(mois[0])} à {ecrireMois(mois.at(-1)!)}
        </caption>
        <colgroup>
          <col />
          <col span={31} />
        </colgroup>
        <thead>
          <tr>
            <td />
            {numeros.map((numero) => (
              <th key={numero} scope="col">
                {numero}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {mois.map((ligne, m) => (
            <tr key={ligne} data-passe={ligne < aujourdhui().slice(0, 7) || undefined}>
              <th scope="row">
                {ecrireMois(ligne).split(" ")[0]}
                {(m === 0 || ligne.endsWith("-01")) && <small>{ligne.slice(0, 4)}</small>}
              </th>
              {joursDuMois(ligne).map((jour, n) => (
                <td key={jour}>{dessiner(jour, m * 31 + n * 3 + (n >> 2), false)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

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

/** Flèches pour avancer ou reculer dans le calendrier d'équipe. */
export function ChoixSemaines({ debut, semaines, surChoix }: Readonly<{ debut: string; semaines: number; surChoix: (debut: string) => void }>) {
  return (
    <div className="choix-mois">
      <button type="button" className="bouton bouton-secondaire" aria-label="Semaines précédentes" onClick={() => surChoix(ajouterJours(debut, -7 * semaines))}>
        ‹
      </button>
      <strong aria-live="polite">{majuscule(ecrirePeriode(debut, ajouterJours(debut, 7 * semaines - 3)))}</strong>
      <button type="button" className="bouton bouton-secondaire" aria-label="Semaines suivantes" onClick={() => surChoix(ajouterJours(debut, 7 * semaines))}>
        ›
      </button>
    </div>
  );
}

/** Un seul mois, en grand : une ligne par semaine. */
export function MurMois({ mois, ...mur }: Mur & { mois: string }) {
  const jours = useMemo(() => joursDuMois(mois), [mois]);
  const dessiner = useJours(mur, jours, sauterSemaine);
  const lundis = [...new Set(jours.map(trouverLundi))];
  return (
    <table className="mur mur-mois">
      <caption className="masque">{ecrireMois(mois)}</caption>
      <thead>
        <tr>
          {JOURS_SEMAINE.map((nom) => (
            <th key={nom} scope="col">
              <span aria-hidden="true">{nom.slice(0, 3)}.</span>
              <span className="masque">{nom}</span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {lundis.map((lundi, s) => (
          <tr key={lundi}>
            {JOURS_SEMAINE.map((nom, n) => {
              const jour = ajouterJours(lundi, n);
              return <td key={nom}>{jours.includes(jour) && dessiner(jour, s * 7 + n + 9, true)}</td>;
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Les mois à venir : tout le mur sur ordinateur, un mois à la fois sur téléphone. */
export function MurSaisie({ mois, visible, surMois, ...mur }: Mur & { mois: string[]; visible: string; surMois: (mois: string) => void }) {
  const etroit = useEcranEtroit();
  if (!etroit) return <MurAnnee mois={mois} {...mur} />;
  return (
    <>
      <ChoixMois mois={visible} surChoix={surMois} />
      <MurMois mois={visible} {...mur} />
    </>
  );
}

type Equipe = {
  equipe: CalendrierEquipe;
  /** Lundi de la première semaine. */
  debut: string;
  semaines: number;
  /** Demande regardée : ses carreaux sont soulevés. */
  choisie?: { employe: string; jours: string[] } | null;
  /** Demande tout juste validée : ses carreaux passent au four. */
  cuite?: { employe: string; jours: string[] } | null;
};

const EN_CONGE_OU_FORMATION = new Set(["conge", "formation"]);

/** Rang du jour dans sa semaine, lu par le style pour espacer les semaines. */
const placer = (n: number) => ({ "data-jour": "", style: { "--jour": n % 5 } as React.CSSProperties });

/** Une ligne par personne, du lundi au vendredi : on voit d'un coup d'œil qui sera là. */
export function MurEquipe({ equipe: { employes, feries }, debut, semaines, choisie, cuite }: Readonly<Equipe>) {
  const nomsFeries = new Map(feries.map((ferie) => [ferie.date, ferie.nom]));
  const lundis = Array.from({ length: semaines }, (_, n) => ajouterJours(debut, n * 7));
  const jours = lundis.flatMap((lundi) => listerPeriode(lundi, ajouterJours(lundi, 4)));
  const trouver = (employe: CalendrierEquipe["employes"][number], jour: string) => employe.absences.find((a) => a.jours.includes(jour));
  return (
    <section className="defilement" aria-label="Calendrier de l'équipe">
      <table className="mur mur-equipe" style={{ "--semaines": semaines } as React.CSSProperties}>
        <caption className="masque">Absences du {ecrireJour(jours[0])} au {ecrireJour(jours.at(-1)!)}</caption>
        <colgroup>
          <col />
          <col span={jours.length} />
        </colgroup>
        <thead>
          <tr>
            <td />
            {lundis.map((lundi) => (
              <th key={lundi} scope="colgroup" colSpan={5} data-semaine="">
                Semaine du {ecrireJour(lundi).replace(/ \d{4}$/, "")}
              </th>
            ))}
          </tr>
          <tr>
            <td />
            {jours.map((jour, n) => (
              <th key={jour} {...placer(n)} scope="col" aria-label={ecrireJour(jour, true)}>
                {versDate(jour).getDate()}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {employes.map((employe, ligne) => (
            <tr key={employe.id}>
              <th scope="row" title={employe.nom}>
                <span aria-hidden="true">{donnerPrenom(employe.nom)}</span>
                <span className="masque">{employe.nom}</span>
              </th>
              {jours.map((jour, n) => {
                const absence = trouver(employe, jour);
                const ferie = nomsFeries.get(jour);
                const vise = choisie?.employe === employe.nom && choisie.jours.includes(jour);
                const cuit = cuite?.employe === employe.nom ? cuite.jours.indexOf(jour) : -1;
                const marque = absence && { nature: absence.type, statut: absence.statut };
                let texte = ferie ? `Férié : ${ferie}` : "Au bureau";
                if (marque) texte = nommerAbsence(marque.nature, marque.statut);
                return (
                  <td key={jour} {...placer(n)}>
                    <Carreau
                      aria-hidden={undefined}
                      title={`${employe.nom}, ${ecrireJour(jour, true)} : ${texte.toLowerCase()}`}
                      matiere={marque ? choisirMatiere(marque.nature, marque.statut) : choisirCarreau(jour, ferie)}
                      rang={ligne * 5 + n}
                      data-choisi={vise || undefined}
                      data-aujourdhui={jour === aujourdhui() || undefined}
                      {...(cuit >= 0 && { mouvement: "cuisson" as const, delai: cuit * 130 })}
                    >
                      <span className="masque">{texte}</span>
                      {absence && (
                        <span className="lettre" aria-hidden="true">
                          {TYPES_DEMANDE[absence.type][0]}
                        </span>
                      )}
                    </Carreau>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Au bureau ou à distance</th>
            {jours.map((jour, n) => {
              const presents = employes.filter((e) => !EN_CONGE_OU_FORMATION.has(trouver(e, jour)?.type ?? "")).length;
              return (
                <td key={jour} {...placer(n)} data-peu={(!nomsFeries.has(jour) && presents <= employes.length / 2) || undefined}>
                  {nomsFeries.has(jour) ? "–" : presents}
                </td>
              );
            })}
          </tr>
        </tfoot>
      </table>
    </section>
  );
}

/** Explique les carreaux du mur. */
export function Legende({ equipe }: Readonly<{ equipe?: boolean }>) {
  const lignes: [Matiere, string][] = [
    ["conge", "Congé (C)"],
    ["teletravail", "Télétravail (T)"],
    ["formation", "Formation (F)"],
    ["attente-conge", equipe ? "À décider : terre crue" : "En attente : terre crue, pas encore émaillée"],
    ["ferie", "Jour férié"],
    equipe ? ["ouvre", "Au bureau"] : ["repos", "Week-end"],
  ];
  return (
    <ul className="legende" aria-label="Légende">
      {lignes.map(([matiere, texte], n) => (
        <li key={matiere}>
          <Carreau matiere={matiere} rang={n + 1} petit /> {texte}
        </li>
      ))}
    </ul>
  );
}

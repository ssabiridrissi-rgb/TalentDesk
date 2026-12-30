import type { ReactNode } from "react";

type Props = {
  /** Le grand titre : souvent la réponse elle-même, comme « 12 jours à poser ». */
  titre: string;
  /** Nom court de la page, pour l'onglet du navigateur. */
  onglet?: string;
  /** Une phrase sous le titre. */
  intro?: ReactNode;
  /** À droite du titre. */
  actions?: ReactNode;
  /** Sous le titre, dans la bande sombre : choix ou filtres. */
  outils?: ReactNode;
  children: ReactNode;
};

/** Cadre commun d'une page : titre de l'onglet, bande sombre avec le titre, puis le contenu. */
export function Page({ titre, onglet = titre, intro, actions, outils, children }: Readonly<Props>) {
  return (
    <>
      <title>{`${onglet} · TalentDesk`}</title>
      <div className="entete-page">
        <div className="entete-titre">
          <h1 tabIndex={-1}>{titre}</h1>
          {intro && <p>{intro}</p>}
          {outils}
        </div>
        {actions}
      </div>
      <div className="corps">{children}</div>
    </>
  );
}

/** Une partie de page, avec son titre. */
export function Section({ titre, actions, children }: Readonly<{ titre: string; actions?: ReactNode; children: ReactNode }>) {
  return (
    <section className="section">
      <div className="entete-section">
        <h2>{titre}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

/** Barre collée en bas de l'écran : ce qui va se passer, et le bouton pour le faire. */
export function BarreAction({ phrase, suite, children }: Readonly<{ phrase: ReactNode; suite?: ReactNode; children?: ReactNode }>) {
  return (
    <div className="barre-action">
      <output>
        <strong>{phrase}</strong>
        {suite && <div className="barre-suite">{suite}</div>}
      </output>
      {children}
    </div>
  );
}

/** Quelques choix côte à côte, dont un seul est actif. */
export function Bascule<V extends string>({
  libelle,
  options,
  valeur,
  surChoix,
}: Readonly<{
  libelle: string;
  options: [valeur: V, texte: ReactNode][];
  valeur: V;
  surChoix: (valeur: V) => void;
}>) {
  return (
    <fieldset className="bascule" aria-label={libelle}>
      {options.map(([cle, texte]) => (
        <button type="button" key={cle} aria-pressed={cle === valeur} onClick={() => surChoix(cle)}>
          {texte}
        </button>
      ))}
    </fieldset>
  );
}

import type { ReactNode } from "react";

type Props = {
  titre: string;
  /** Une phrase sous le titre. */
  intro?: ReactNode;
  /** Boutons ou liens à côté du titre. */
  actions?: ReactNode;
  children: ReactNode;
};

/** En-tête commun : titre de l'onglet, titre de la page et actions. */
export function Page({ titre, intro, actions, children }: Readonly<Props>) {
  return (
    <>
      <title>{`${titre} · TalentDesk`}</title>
      <div className="entete-page">
        <div>
          <h1 tabIndex={-1}>{titre}</h1>
          {intro && <p>{intro}</p>}
        </div>
        {actions && <div className="actions">{actions}</div>}
      </div>
      {children}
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

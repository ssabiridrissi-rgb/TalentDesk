import type { ReactNode } from "react";

import type { Lecture } from "../api/requetes";

/** Indicateur d'attente, lu aussi par les lecteurs d'écran. */
export function Chargement({ texte = "Chargement" }: Readonly<{ texte?: string }>) {
  return (
    <output className="etat">
      <span className="rond-attente" aria-hidden="true" />
      <span>{texte}…</span>
    </output>
  );
}

/** Message d'erreur, avec un bouton pour réessayer si c'est possible. */
export function MessageErreur({ message, surReessayer }: Readonly<{ message: string; surReessayer?: () => void }>) {
  return (
    <div className="etat" role="alert">
      <p className="texte-erreur">{message}</p>
      {surReessayer && (
        <button type="button" className="bouton" onClick={surReessayer}>
          Réessayer
        </button>
      )}
    </div>
  );
}

/** Liste vide : dit ce qu'on trouvera ici, et propose la prochaine action. */
export function EtatVide({ titre, children }: Readonly<{ titre: string; children?: ReactNode }>) {
  return (
    <div className="etat etat-vide">
      <p className="etat-titre">{titre}</p>
      {children}
    </div>
  );
}

/** Affiche l'attente, l'erreur ou le contenu d'une lecture. Toutes les pages réagissent ainsi de la même façon. */
export function Resultat<T>({ lecture, children }: Readonly<{ lecture: Lecture<T>; children: (donnees: T) => ReactNode }>) {
  if (lecture.erreur) return <MessageErreur message={lecture.erreur} surReessayer={lecture.relire} />;
  if (lecture.donnees === null) return <Chargement />;
  return <div aria-busy={lecture.enCours}>{children(lecture.donnees)}</div>;
}

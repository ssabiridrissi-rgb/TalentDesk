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

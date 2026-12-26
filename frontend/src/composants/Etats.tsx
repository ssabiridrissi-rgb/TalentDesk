/** Indicateur d'attente, lu aussi par les lecteurs d'écran. */
export function Chargement({ texte = "Chargement" }: { texte?: string }) {
  return (
    <div className="etat" role="status">
      <span className="rond-attente" aria-hidden="true" />
      <p>{texte}…</p>
    </div>
  );
}

/** Message d'erreur, avec un bouton pour réessayer si c'est possible. */
export function MessageErreur({ message, surReessayer }: { message: string; surReessayer?: () => void }) {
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

import { useEffect, useId, useRef, type ReactNode } from "react";

import { useAction } from "../api/requetes";

/**
 * Fenêtre au-dessus de la page. <dialog> gère seul la touche Échap et bloque la page derrière.
 * Le curseur revient au bouton d'ouverture à la fermeture.
 */
export function Dialogue({ titre, surFermer, children }: Readonly<{ titre: string; surFermer: () => void; children: ReactNode }>) {
  const fenetre = useRef<HTMLDialogElement>(null);
  const id = useId();

  useEffect(() => {
    const element = fenetre.current!;
    const ouvreur = document.activeElement as HTMLElement | null;
    element.showModal();
    return () => {
      element.close();
      // L'ouvreur a pu disparaître : une demande validée quitte la liste.
      if (ouvreur?.isConnected) ouvreur.focus();
      else document.querySelector<HTMLElement>("h1")?.focus();
    };
  }, []);

  return (
    <dialog
      ref={fenetre}
      className="dialogue"
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        surFermer();
      }}
    >
      <h2 id={id}>{titre}</h2>
      {children}
    </dialog>
  );
}

type Props = {
  titre: string;
  /** Verbe et objet : « Annuler la demande », jamais « OK ». */
  action: string;
  retour?: string;
  danger?: boolean;
  /** true tant que l'action n'est pas possible. */
  bloquee?: boolean;
  surConfirmer: () => Promise<void>;
  surFermer: () => void;
  /** Contrôle des champs. Renvoie false pour ne rien envoyer. */
  avantEnvoi?: (formulaire: HTMLFormElement) => boolean;
  children?: ReactNode;
};

/** Demande un accord avant une action importante. L'erreur éventuelle reste dans la fenêtre. */
export function Confirmation({ titre, action, retour = "Retour", danger, bloquee, surConfirmer, surFermer, avantEnvoi, children }: Readonly<Props>) {
  const { enCours, erreur, lancer } = useAction();

  async function confirmer() {
    if (await lancer(surConfirmer)) surFermer();
  }

  return (
    <Dialogue titre={titre} surFermer={() => !enCours && surFermer()}>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (enCours || bloquee || avantEnvoi?.(e.currentTarget) === false) return;
          void confirmer();
        }}
      >
        {children}
        {erreur && (
          <p className="texte-erreur" role="alert">
            {erreur}
          </p>
        )}
        <div className="actions">
          <button type="button" className="bouton bouton-secondaire" onClick={surFermer} disabled={enCours}>
            {retour}
          </button>
          <button type="submit" className={danger ? "bouton bouton-danger" : "bouton"} disabled={enCours || bloquee}>
            {enCours ? "Envoi…" : action}
          </button>
        </div>
      </form>
    </Dialogue>
  );
}

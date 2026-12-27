import { useCallback, useEffect, useState } from "react";

import { api, ErreurApi } from "./client";

export type Lecture<T> = {
  donnees: T | null;
  erreur: string | null;
  /** Code de l'erreur, par exemple INTROUVABLE. */
  codeErreur: string | null;
  /** true pendant toute lecture, même si d'anciennes données restent affichées. */
  enCours: boolean;
  relire: () => void;
};

/** Texte à montrer pour n'importe quelle erreur. */
export function lireMessage(erreur: unknown): string {
  return erreur instanceof ErreurApi ? erreur.message : "Une erreur inattendue est arrivée. Réessayez.";
}

/**
 * Lit une route du backend et la relit quand l'adresse change.
 * Une réponse arrivée trop tard est ignorée : elle ne remplace jamais une plus récente.
 */
export function useLecture<T>(chemin: string | null): Lecture<T> {
  const [donnees, setDonnees] = useState<T | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [codeErreur, setCodeErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(chemin !== null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (chemin === null) {
      setDonnees(null);
      setErreur(null);
      setEnCours(false);
      return;
    }
    const arret = new AbortController();
    setEnCours(true);
    setErreur(null);
    api
      .lire<T>(chemin, arret.signal)
      .then((reponse) => {
        if (!arret.signal.aborted) setDonnees(reponse);
      })
      .catch((e: unknown) => {
        if (arret.signal.aborted) return;
        setDonnees(null);
        setErreur(lireMessage(e));
        setCodeErreur(e instanceof ErreurApi ? e.code : null);
      })
      .finally(() => {
        if (!arret.signal.aborted) setEnCours(false);
      });
    return () => arret.abort();
  }, [chemin, version]);

  const relire = useCallback(() => setVersion((n) => n + 1), []);
  return { donnees, erreur, codeErreur: erreur && codeErreur, enCours, relire };
}

/** Suit une action de l'utilisateur : attente et erreur. Renvoie true si elle a réussi. */
export function useAction() {
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function lancer(action: () => Promise<void>): Promise<boolean> {
    setEnCours(true);
    setErreur(null);
    try {
      await action();
      return true;
    } catch (e) {
      setErreur(lireMessage(e));
      return false;
    } finally {
      setEnCours(false);
    }
  }

  return { enCours, erreur, lancer, effacerErreur: () => setErreur(null) };
}

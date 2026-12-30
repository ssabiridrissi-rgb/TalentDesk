import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { api, ecouterJetonRefuse, ErreurApi, garderJeton, lireJeton } from "./client";
import type { Utilisateur } from "./types";

type Session = {
  utilisateur: Utilisateur | null;
  chargement: boolean;
  erreur: string | null;
  /** true si la session s'est fermée seule, parce que le jeton a expiré. */
  expiree: boolean;
  /** true après « Quitter » : la personne suivante ne reprend pas la page de la précédente. */
  quittee: boolean;
  connecter: (email: string, motDePasse: string) => Promise<void>;
  deconnecter: () => void;
};

const ContexteSession = createContext<Session | null>(null);

/** Garde l'utilisateur connecté et le partage avec toutes les pages. */
export function FournisseurSession({ children }: Readonly<{ children: ReactNode }>) {
  const [utilisateur, setUtilisateur] = useState<Utilisateur | null>(null);
  const [chargement, setChargement] = useState(lireJeton() !== null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [expiree, setExpiree] = useState(false);
  const [quittee, setQuittee] = useState(false);

  // Au premier affichage, on retrouve l'utilisateur à partir du jeton gardé.
  useEffect(() => {
    ecouterJetonRefuse(() => {
      garderJeton(null);
      setUtilisateur(null);
      setExpiree(true);
    });
    if (!lireJeton()) return;
    api
      .lire<{ utilisateur: Utilisateur }>("/api/moi")
      .then((reponse) => setUtilisateur(reponse.utilisateur))
      .catch((e: ErreurApi) => {
        // 401 : la session est déjà fermée ci-dessus. Sinon, on affiche la panne.
        if (e.statut !== 401) setErreur(e.message);
      })
      .finally(() => setChargement(false));
  }, []);

  const connecter = useCallback(async (email: string, motDePasse: string): Promise<void> => {
    const reponse = await api.poster<{ jeton: string; utilisateur: Utilisateur }>("/api/auth/connexion", {
      email,
      mot_de_passe: motDePasse,
    });
    garderJeton(reponse.jeton);
    setErreur(null);
    setExpiree(false);
    setQuittee(false);
    setUtilisateur(reponse.utilisateur);
  }, []);

  const deconnecter = useCallback((): void => {
    garderJeton(null);
    setExpiree(false);
    setQuittee(true);
    setUtilisateur(null);
  }, []);

  // Le même objet tant que rien ne change : les pages ne se redessinent pas pour rien.
  const session = useMemo(
    () => ({ utilisateur, chargement, erreur, expiree, quittee, connecter, deconnecter }),
    [utilisateur, chargement, erreur, expiree, quittee, connecter, deconnecter],
  );

  return <ContexteSession.Provider value={session}>{children}</ContexteSession.Provider>;
}

/** Donne la session à une page. */
export function useSession(): Session {
  const session = useContext(ContexteSession);
  if (!session) throw new Error("useSession doit être utilisé dans FournisseurSession.");
  return session;
}

/** Donne l'utilisateur connecté à une page réservée. */
export function useUtilisateur(): Utilisateur {
  const { utilisateur } = useSession();
  if (!utilisateur) throw new Error("Cette page demande une connexion.");
  return utilisateur;
}

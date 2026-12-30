import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { api, ErreurApi, garderJeton, lireJeton } from "./client";

export type Role = "employe" | "manager" | "rh";

export type Utilisateur = {
  employe_id: number;
  nom: string;
  email: string;
  role: Role;
};

type Session = {
  utilisateur: Utilisateur | null;
  chargement: boolean;
  erreur: string | null;
  connecter: (email: string, motDePasse: string) => Promise<void>;
  deconnecter: () => void;
};

// Avec les services simulés, le faux backend connecte l'utilisateur sans mot de passe.
const MODE_SIMULATION = import.meta.env.VITE_MODE_SIMULATION === "true";

const ContexteSession = createContext<Session | null>(null);

/** Garde l'utilisateur connecté et le partage avec toutes les pages. */
export function FournisseurSession({ children }: Readonly<{ children: ReactNode }>) {
  const doitVerifier = MODE_SIMULATION || lireJeton() !== null;
  const [utilisateur, setUtilisateur] = useState<Utilisateur | null>(null);
  const [chargement, setChargement] = useState(doitVerifier);
  const [erreur, setErreur] = useState<string | null>(null);

  // Au premier affichage, on retrouve l'utilisateur à partir du jeton gardé.
  useEffect(() => {
    if (!doitVerifier) return;
    api
      .lire<{ utilisateur: Utilisateur }>("/api/moi")
      .then((reponse) => setUtilisateur(reponse.utilisateur))
      .catch((e: ErreurApi) => {
        // 401 : le jeton a expiré, il faut se reconnecter. Sinon, on affiche la panne.
        if (e.statut === 401) garderJeton(null);
        else setErreur(e.message);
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
    setUtilisateur(reponse.utilisateur);
  }, []);

  const deconnecter = useCallback((): void => {
    garderJeton(null);
    setUtilisateur(null);
  }, []);

  // Le même objet tant que rien ne change : les pages ne se redessinent pas pour rien.
  const session = useMemo(
    () => ({ utilisateur, chargement, erreur, connecter, deconnecter }),
    [utilisateur, chargement, erreur, connecter, deconnecter],
  );

  return <ContexteSession.Provider value={session}>{children}</ContexteSession.Provider>;
}

/** Donne la session à une page. */
export function useSession(): Session {
  const session = useContext(ContexteSession);
  if (!session) throw new Error("useSession doit être utilisé dans FournisseurSession.");
  return session;
}

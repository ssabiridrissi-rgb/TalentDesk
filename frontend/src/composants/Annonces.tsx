import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

import { useSession } from "../api/session";

const ContexteAnnonce = createContext<(texte: string) => void>(() => {});

/** Confirme une action réussie en bas de l'écran. Le message reste jusqu'au suivant ou jusqu'à sa fermeture. */
export function FournisseurAnnonces({ children }: Readonly<{ children: ReactNode }>) {
  const [texte, setTexte] = useState<string | null>(null);
  const { utilisateur } = useSession();
  // La personne suivante ne doit pas lire le message de la précédente.
  useEffect(() => setTexte(null), [utilisateur?.employe_id]);
  const annoncer = useCallback((nouveau: string) => setTexte(nouveau), []);
  return (
    <ContexteAnnonce.Provider value={annoncer}>
      {children}
      {/* La zone existe toujours : un lecteur d'écran n'annonce pas une zone qui vient d'apparaître. */}
      <output className="annonces">
        {texte && (
          <div className="annonce">
            <span>{texte}</span>
            <button type="button" className="lien" onClick={() => setTexte(null)}>
              Fermer
            </button>
          </div>
        )}
      </output>
    </ContexteAnnonce.Provider>
  );
}

export const useAnnonce = () => useContext(ContexteAnnonce);

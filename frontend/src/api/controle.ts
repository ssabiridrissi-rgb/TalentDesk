import { useEffect, useRef, useState } from "react";

import { api } from "./client";
import { lireMessage } from "./requetes";
import type { Etude, Saisie } from "./types";

/**
 * Demande au backend d'étudier une demande sans la créer, un court instant après la dernière modification.
 * Les règles restent ainsi à un seul endroit. `saisie` vaut null tant qu'elle est incomplète, et ne change
 * d'identité que si son contenu change (useMemo).
 */
export function useControle(saisie: Saisie | null) {
  const [etude, setEtude] = useState<Etude | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const numero = useRef(0);

  useEffect(() => {
    // Seule la dernière question compte : une réponse lente à une ancienne saisie est ignorée.
    const actuel = ++numero.current;
    setEtude(null);
    setErreur(null);
    if (!saisie) return;
    const minuteur = setTimeout(() => {
      api
        .poster<Etude>("/api/demandes/verifier", saisie)
        .then((reponse) => actuel === numero.current && setEtude(reponse))
        .catch((e) => actuel === numero.current && setErreur(lireMessage(e)));
    }, 250);
    return () => clearTimeout(minuteur);
  }, [saisie]);

  return { etude, erreur, conforme: etude !== null && etude.anomalies.length === 0 };
}

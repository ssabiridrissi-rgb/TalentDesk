import { useSyncExternalStore } from "react";

const ETROIT = globalThis.matchMedia("(max-width: 48rem)");

/** true sur un téléphone : le mur de douze mois n'y serait pas lisible. */
export function useEcranEtroit(): boolean {
  return useSyncExternalStore(
    (surChangement) => {
      ETROIT.addEventListener("change", surChangement);
      return () => ETROIT.removeEventListener("change", surChangement);
    },
    () => ETROIT.matches,
  );
}

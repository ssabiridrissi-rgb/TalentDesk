/** Trie des dates « 2026-12-30 » sans changer la liste de départ. */
export const trierDates = (dates: Iterable<string>): string[] => [...dates].sort((a, b) => a.localeCompare(b));

/** Donne à chaque élément une clé stable pour React, même si deux éléments ont le même texte. */
export function avecCles<T>(elements: readonly T[], nommer: (element: T) => string): { cle: string; element: T }[] {
  const vus = new Map<string, number>();
  return elements.map((element) => {
    const nom = nommer(element);
    const fois = (vus.get(nom) ?? 0) + 1;
    vus.set(nom, fois);
    return { cle: `${nom}#${fois}`, element };
  });
}
